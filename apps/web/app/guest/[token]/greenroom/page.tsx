"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { StudioMediaRoom } from "@/components/studio-media-room";
import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { readGuestMediaPreferences, type StudioMediaSessionResponse, writeGuestMediaPreferences } from "@/lib/media";
import { type StudioSnapshot, formatStudioEnum, participantStateTone, studioSocketUrl } from "@/lib/studio";

export default function GuestGreenroomPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = typeof params.token === "string" ? params.token : "";
  const participantId = searchParams.get("participantId") ?? "";
  const autoJoin = searchParams.get("autojoin") === "1";
  const [guestAccessToken, setGuestAccessToken] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!participantId) {
      setLoading(false);
      return;
    }

    const storedToken = window.sessionStorage.getItem(`openstream.guest.${participantId}`);
    setGuestAccessToken(storedToken);

    if (!storedToken) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void apiFetch<{ snapshot: StudioSnapshot }>(`/guest-participants/${participantId}`, {
      headers: {
        "x-guest-token": storedToken
      }
    })
      .then((response) => setSnapshot(response.snapshot))
      .catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Unable to load greenroom."))
      .finally(() => setLoading(false));
  }, [participantId]);

  useEffect(() => {
    if (!snapshot?.studio.id || !guestAccessToken || !participantId) {
      return;
    }

    const socket = new WebSocket(
      studioSocketUrl(snapshot.studio.id, {
        guestToken: guestAccessToken,
        participantId
      })
    );

    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as { payload?: StudioSnapshot; type?: string };
      if (message.type === "studio.snapshot" && message.payload) {
        setSnapshot(message.payload);
      }
    };

    return () => socket.close();
  }, [guestAccessToken, participantId, snapshot?.studio.id]);

  const participant = snapshot?.participants.find((entry) => entry.id === participantId) ?? null;
  const activeScene = snapshot?.scenes.find((scene) => scene.isActive) ?? null;

  const toggleReady = async (isReady: boolean) => {
    if (!guestAccessToken) {
      return;
    }

    setBusy("ready");
    setError(null);
    try {
      const response = await apiFetch<{ snapshot: StudioSnapshot }>(`/guest-participants/${participantId}/ready`, {
        method: "POST",
        headers: {
          "x-guest-token": guestAccessToken
        },
        body: {
          isReady
        }
      });
      setSnapshot(response.snapshot);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update readiness.");
    } finally {
      setBusy(null);
    }
  };

  const leaveStudio = async () => {
    if (!guestAccessToken) {
      return;
    }

    setBusy("leave");
    setError(null);
    try {
      await apiFetch(`/guest-participants/${participantId}/leave`, {
        method: "POST",
        headers: {
          "x-guest-token": guestAccessToken
        }
      });
      window.sessionStorage.removeItem(`openstream.guest.${participantId}`);
      window.sessionStorage.removeItem(`openstream.guest-media.${participantId}`);
      router.push(`/guest/${token}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to leave the studio.");
    } finally {
      setBusy(null);
    }
  };

  const createMediaSession = async (): Promise<StudioMediaSessionResponse> => {
    if (!guestAccessToken) {
      throw new Error("Guest access is invalid or expired.");
    }

    const response = await apiFetch<StudioMediaSessionResponse>(`/guest-participants/${participantId}/media-session`, {
      headers: {
        "x-guest-token": guestAccessToken
      }
    });
    setSnapshot(response.snapshot);
    return response;
  };

  if (!participantId || !guestAccessToken) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <Card>
          <p className="text-sm text-[var(--muted)]">Your guest session has expired. Rejoin from the studio invite to get a fresh access token.</p>
          <Link className="mt-4 inline-block" href={`/guest/${token}`}>
            <Button>Return to guest join</Button>
          </Link>
        </Card>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <Card>
          <p className="text-sm text-[var(--muted)]">Loading greenroom status...</p>
        </Card>
      </main>
    );
  }

  if (!snapshot || !participant) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <Card>
          <p className="text-sm text-red-600">{error ?? "Your guest session could not be loaded."}</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <div className="space-y-6">
        <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Greenroom</p>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${participantStateTone(participant.state)}`}>
                {formatStudioEnum(participant.state)}
              </span>
            </div>
            <h1 className="mt-3 text-4xl font-semibold text-ink">{snapshot.studio.name}</h1>
            <p className="mt-4 text-[var(--muted)]">
              You are signed in as <span className="font-medium text-ink">{participant.displayName}</span>. The host can move you between greenroom, backstage, and on stage in real time.
            </p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Ready state</p>
                <p className="mt-2 text-lg font-semibold text-ink">{participant.isReady ? "Ready to go" : "Needs a moment"}</p>
              </div>
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Live scene</p>
                <p className="mt-2 text-lg font-semibold text-ink">{activeScene?.name ?? "No active scene"}</p>
              </div>
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Studio status</p>
                <p className="mt-2 text-lg font-semibold text-ink">{formatStudioEnum(snapshot.studio.status)}</p>
              </div>
            </div>
          </Card>
          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Guest controls</p>
            <div className="mt-6 space-y-4">
              <Link href={`/guest/${token}/preflight?participantId=${participantId}`}>
                <Button tone="ghost">Run preflight</Button>
              </Link>
              <Button disabled={busy === "ready" || participant.isReady || participant.state === "LEFT"} onClick={() => void toggleReady(true)}>
                I&apos;m ready
              </Button>
              <Button disabled={busy === "ready" || !participant.isReady || participant.state === "LEFT"} tone="ghost" onClick={() => void toggleReady(false)}>
                Need a moment
              </Button>
              <Button disabled={busy === "leave"} tone="secondary" onClick={() => void leaveStudio()}>
                Leave studio
              </Button>
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
            </div>
          </Card>
        </div>

        <StudioMediaRoom
          autoJoin={autoJoin}
          connectLabel="Enter greenroom"
          description="Enter the greenroom with your camera, microphone, and screen share ready so the host can bring you on quickly."
          fetchMediaSession={createMediaSession}
          initialPreferences={readGuestMediaPreferences(participantId)}
          onPreferencesChange={(preferences) => writeGuestMediaPreferences(participantId, preferences)}
          onSnapshot={(nextSnapshot) => setSnapshot(nextSnapshot)}
          preflightHref={`/guest/${token}/preflight?participantId=${participantId}`}
          snapshot={snapshot}
          title="Enter greenroom"
        />
      </div>
    </main>
  );
}
