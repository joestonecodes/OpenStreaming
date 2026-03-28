"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { StudioMediaPreflight } from "@/components/studio-media-preflight";
import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { readGuestMediaPreferences, writeGuestMediaPreferences } from "@/lib/media";
import type { StudioSnapshot } from "@/lib/studio";

export default function GuestPreflightPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = typeof params.token === "string" ? params.token : "";
  const participantId = searchParams.get("participantId") ?? "";
  const [guestAccessToken, setGuestAccessToken] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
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
      .catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Unable to load guest preflight."))
      .finally(() => setLoading(false));
  }, [participantId]);

  if (!participantId || !guestAccessToken) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <Card>
          <p className="text-sm text-[var(--muted)]">Your guest session has expired. Rejoin from the studio invite to get a fresh access token.</p>
          <Button className="mt-4" onClick={() => router.push(`/guest/${token}`)}>
            Return to guest join
          </Button>
        </Card>
      </main>
    );
  }

  if (loading) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl items-center px-6 py-12">
        <Card>
          <p className="text-sm text-[var(--muted)]">Loading guest preflight...</p>
        </Card>
      </main>
    );
  }

  if (!snapshot) {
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
      <StudioMediaPreflight
        continueLabel="Enter greenroom"
        description="Check your devices once, then go straight into the greenroom with your camera and microphone ready."
        initialPreferences={readGuestMediaPreferences(participantId)}
        onContinue={() => router.push(`/guest/${token}/greenroom?participantId=${participantId}&autojoin=1`)}
        onPreferencesChange={(preferences) => writeGuestMediaPreferences(participantId, preferences)}
        title={`${snapshot.studio.name} preflight`}
      />
    </main>
  );
}
