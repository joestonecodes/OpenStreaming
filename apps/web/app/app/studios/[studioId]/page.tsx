"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { StudioMediaRoom } from "@/components/studio-media-room";
import { Button, Card, Field, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { mergeMediaPreferences, parseMediaPreferences, type StudioMediaSessionResponse } from "@/lib/media";
import { useSession } from "@/lib/session";
import { type StudioSnapshot, formatStudioEnum, participantStateTone, studioSocketUrl, studioStatusTone } from "@/lib/studio";

type Participant = StudioSnapshot["participants"][number];

export default function StudioControlRoomPage() {
  const params = useParams<{ studioId: string }>();
  const searchParams = useSearchParams();
  const studioId = typeof params.studioId === "string" ? params.studioId : "";
  const { activeWorkspaceId, refresh, session } = useSession();
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [resolvedWorkspaceId, setResolvedWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!studioId || !session?.memberships?.length) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const workspaceIds = [activeWorkspaceId, ...session.memberships.map((membership) => membership.workspaceId)].filter(
      (value, index, values): value is string => Boolean(value) && values.indexOf(value) === index
    );

    void (async () => {
      for (const workspaceId of workspaceIds) {
        try {
          const response = await apiFetch<StudioSnapshot>(`/workspaces/${workspaceId}/studios/${studioId}`);
          setSnapshot(response);
          setResolvedWorkspaceId(workspaceId);
          setLoading(false);
          return;
        } catch {
          continue;
        }
      }

      setError("Studio not found in any workspace you can manage.");
      setLoading(false);
    })();
  }, [activeWorkspaceId, session?.memberships, studioId]);

  useEffect(() => {
    if (!snapshot?.studio.id) {
      return;
    }

    const socket = new WebSocket(studioSocketUrl(snapshot.studio.id));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as { payload?: StudioSnapshot; type?: string };
      if (message.type === "studio.snapshot" && message.payload) {
        setSnapshot(message.payload);
        setResolvedWorkspaceId(message.payload.studio.workspaceId);
      }
    };

    return () => socket.close();
  }, [snapshot?.studio.id]);

  const mutateStudio = async (path: string, body?: unknown) => {
    if (!resolvedWorkspaceId || !session?.csrfToken) {
      setError("Your session is missing workspace access.");
      return null;
    }

    const response = await apiFetch<StudioSnapshot>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}${path}`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body
    });
    setSnapshot(response);
    return response;
  };

  const createScene = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy("scene");
    setError(null);

    try {
      await mutateStudio("/scenes", {
        name: form.get("name"),
        layout: form.get("layout")
      });
      formElement.reset();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create scene.");
    } finally {
      setBusy(null);
    }
  };

  const createInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!resolvedWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy("invite");
    setError(null);

    try {
      const response = await apiFetch<{ inviteUrl: string }>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}/invites`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {
          label: form.get("label") || undefined,
          email: form.get("email") || undefined,
          role: form.get("role")
        }
      });
      setLatestInviteUrl(response.inviteUrl);
      formElement.reset();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create invite.");
    } finally {
      setBusy(null);
    }
  };

  const setStudioStatus = async (status: StudioSnapshot["studio"]["status"]) => {
    setBusy(`status:${status}`);
    setError(null);
    try {
      await mutateStudio("/status", { status });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to change studio status.");
    } finally {
      setBusy(null);
    }
  };

  const activateScene = async (sceneId: string) => {
    setBusy(`activate:${sceneId}`);
    setError(null);
    try {
      await mutateStudio(`/scenes/${sceneId}/activate`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to activate scene.");
    } finally {
      setBusy(null);
    }
  };

  const duplicateScene = async (sceneId: string) => {
    setBusy(`duplicate:${sceneId}`);
    setError(null);
    try {
      await mutateStudio(`/scenes/${sceneId}/duplicate`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to duplicate scene.");
    } finally {
      setBusy(null);
    }
  };

  const moveParticipant = async (participantId: string, state: Participant["state"]) => {
    setBusy(`participant:${participantId}:${state}`);
    setError(null);
    try {
      await mutateStudio(`/participants/${participantId}/state`, { state });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to move participant.");
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <Card>
        <p className="text-sm text-[var(--muted)]">Loading studio control room...</p>
      </Card>
    );
  }

  if (!snapshot) {
    return (
      <Card>
        <p className="text-sm text-red-600">{error ?? "This studio could not be loaded."}</p>
      </Card>
    );
  }

  const greenroom = snapshot.participants.filter((participant) => participant.state === "GREENROOM");
  const backstage = snapshot.participants.filter((participant) => participant.state === "BACKSTAGE");
  const onStage = snapshot.participants.filter((participant) => participant.state === "ON_STAGE");
  const removed = snapshot.participants.filter((participant) => participant.state === "REMOVED");
  const readyParticipants = snapshot.participants.filter(
    (participant) => participant.isReady && participant.state !== "LEFT" && participant.state !== "REMOVED"
  ).length;
  const autoJoin = searchParams.get("autojoin") === "1";
  const mediaPreferences = parseMediaPreferences(session?.user?.preferences);

  const saveMediaPreferences = async (nextPreferences: typeof mediaPreferences) => {
    if (!session?.csrfToken || !session.user) {
      return;
    }

    await apiFetch("/auth/profile", {
      method: "PATCH",
      csrfToken: session.csrfToken,
      body: {
        name: session.user.name,
        preferences: mergeMediaPreferences(session.user.preferences, nextPreferences)
      }
    });

    await refresh();
  };

  const createMediaSession = async (): Promise<StudioMediaSessionResponse> => {
    if (!resolvedWorkspaceId || !session?.csrfToken) {
      throw new Error("Your session is missing workspace access.");
    }

    const response = await apiFetch<StudioMediaSessionResponse>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}/media-session`, {
      method: "POST",
      csrfToken: session.csrfToken
    });
    setSnapshot(response.snapshot);
    return response;
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Studio</p>
                  <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${studioStatusTone(snapshot.studio.status)}`}>
                    {formatStudioEnum(snapshot.studio.status)}
                  </span>
                </div>
                <h1 className="mt-3 text-4xl font-semibold text-ink">{snapshot.studio.name}</h1>
                <p className="mt-3 max-w-3xl text-[var(--muted)]">
                  {snapshot.studio.description ?? "Enter the room here, verify devices, and hand off live switching to the producer console when you are ready."}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link href={`/app/studios/${studioId}/producer`}>
                  <Button>Open producer</Button>
                </Link>
                <Link href={`/app/studios/${studioId}/stage`}>
                  <Button tone="secondary">Stage editor</Button>
                </Link>
                <Link href={`/app/studios/${studioId}/preflight`}>
                  <Button tone="ghost">Run preflight</Button>
                </Link>
                <Button disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>
                  Start rehearsal
                </Button>
                <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>
                  Go live
                </Button>
                <Button disabled={busy === "status:ENDED"} tone="secondary" onClick={() => void setStudioStatus("ENDED")}>
                  End show
                </Button>
              </div>
            </div>
          </Card>

          {error ? (
            <Card>
              <p className="text-sm text-red-600">{error}</p>
            </Card>
          ) : null}

          <StudioMediaRoom
            autoJoin={autoJoin}
            connectLabel="Enter studio"
            description="Your camera preview should appear here first, then you can join the room with mic, camera, and screen share."
            fetchMediaSession={createMediaSession}
            initialPreferences={mediaPreferences}
            onPreferencesChange={saveMediaPreferences}
            onSnapshot={(nextSnapshot) => setSnapshot(nextSnapshot)}
            preflightHref={`/app/studios/${studioId}/preflight`}
            snapshot={snapshot}
            title="Studio entry"
          />
        </div>

        <div className="space-y-6">
          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">At a glance</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Ready</p>
                <p className="mt-2 text-3xl font-semibold text-ink">{readyParticipants}</p>
              </div>
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">On stage</p>
                <p className="mt-2 text-3xl font-semibold text-ink">{snapshot.stats.onStageCount}</p>
              </div>
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Greenroom</p>
                <p className="mt-2 text-3xl font-semibold text-ink">{greenroom.length}</p>
              </div>
              <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Invites</p>
                <p className="mt-2 text-3xl font-semibold text-ink">{snapshot.invites.filter((invite) => invite.isActive).length}</p>
              </div>
            </div>
          </Card>

          <Card>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Scenes</p>
                <h2 className="mt-2 text-2xl font-semibold text-ink">Current layouts</h2>
              </div>
              <p className="text-sm text-[var(--muted)]">Live: {snapshot.scenes.find((scene) => scene.isActive)?.name ?? "None"}</p>
            </div>

            <div className="mt-4 space-y-3">
              {snapshot.scenes.slice(0, 4).map((scene) => (
                <div key={scene.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-ink">{scene.name}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">{formatStudioEnum(scene.layout)}</p>
                    </div>
                    <div className="flex gap-2">
                      {scene.isActive ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
                          Live
                        </span>
                      ) : (
                        <Button disabled={busy === `activate:${scene.id}`} tone="ghost" onClick={() => void activateScene(scene.id)}>
                          Activate
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Queue</p>
            <div className="mt-4 space-y-3">
              {greenroom.slice(0, 3).map((participant) => (
                <div key={participant.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-ink">{participant.displayName}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">{formatStudioEnum(participant.role)} / waiting</p>
                    </div>
                    <Button disabled={busy === `participant:${participant.id}:BACKSTAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "BACKSTAGE")}>
                      Admit backstage
                    </Button>
                  </div>
                </div>
              ))}

              {!greenroom.length ? (
                <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 p-4 text-sm text-[var(--muted)]">
                  No one is waiting in the greenroom.
                </div>
              ) : null}
            </div>
          </Card>
        </div>
      </div>

      <details className="rounded-[28px] border border-[var(--border)] bg-[var(--panel)] p-6 shadow-panel">
        <summary className="cursor-pointer list-none text-lg font-semibold text-ink">Advanced studio tools</summary>
        <p className="mt-2 text-sm text-[var(--muted)]">Scene creation, invite management, and full people-lane controls live here so the entry screen stays calm.</p>

        <div className="mt-6 grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <Card>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Scenes</p>
                <h2 className="mt-2 text-2xl font-semibold text-ink">Program layouts</h2>
              </div>
              <p className="text-sm text-[var(--muted)]">Active scene: {snapshot.scenes.find((scene) => scene.isActive)?.name ?? "None"}</p>
            </div>
            <form className="mt-6 grid gap-4 md:grid-cols-[1fr_220px_auto]" onSubmit={createScene}>
              <Field label="Scene name" name="name" required />
              <Select label="Layout" name="layout" defaultValue="INTERVIEW">
                <option value="SINGLE">Single speaker</option>
                <option value="INTERVIEW">Interview split</option>
                <option value="GRID">Grid</option>
                <option value="SCREEN_SHARE">Screen share</option>
                <option value="PIP">Picture in picture</option>
                <option value="MEDIA">Full-screen media</option>
              </Select>
              <div className="self-end">
                <Button className="w-full" disabled={busy === "scene"} type="submit">
                  {busy === "scene" ? "Adding..." : "Add scene"}
                </Button>
              </div>
            </form>
            <div className="mt-6 space-y-3">
              {snapshot.scenes.map((scene) => (
                <div key={scene.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold text-ink">{scene.name}</h3>
                        {scene.isActive ? (
                          <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-700">
                            Live
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-2 text-sm text-[var(--muted)]">{formatStudioEnum(scene.layout)}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button disabled={busy === `activate:${scene.id}` || scene.isActive} tone="ghost" onClick={() => void activateScene(scene.id)}>
                        Activate
                      </Button>
                      <Button disabled={busy === `duplicate:${scene.id}`} tone="secondary" onClick={() => void duplicateScene(scene.id)}>
                        Duplicate
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Guest access</p>
            <h2 className="mt-2 text-2xl font-semibold text-ink">Secure studio invite links</h2>
            <form className="mt-6 space-y-4" onSubmit={createInvite}>
              <Field label="Guest label" name="label" placeholder="Episode guest" />
              <Field label="Guest email" name="email" placeholder="guest@example.com" type="email" />
              <Select label="Role" name="role" defaultValue="GUEST">
                <option value="GUEST">Guest</option>
                <option value="PRODUCER">Producer</option>
                <option value="HOST">Host</option>
              </Select>
              <Button disabled={busy === "invite"} type="submit">
                {busy === "invite" ? "Creating link..." : "Create invite link"}
              </Button>
            </form>
            {latestInviteUrl ? (
              <div className="mt-6 rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Latest invite</p>
                <a className="mt-3 block break-all text-sm font-medium text-signal underline" href={latestInviteUrl} rel="noreferrer" target="_blank">
                  {latestInviteUrl}
                </a>
              </div>
            ) : null}
            <div className="mt-6 space-y-3">
              {snapshot.invites.map((invite) => (
                <div key={invite.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-ink">{invite.label ?? invite.email ?? "Link-only invite"}</p>
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        {formatStudioEnum(invite.role)} - expires {new Date(invite.expiresAt).toLocaleString()}
                      </p>
                    </div>
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${invite.isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-700"}`}>
                      {invite.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-4">
          <ParticipantColumn
            title="Greenroom"
            participants={greenroom}
            renderActions={(participant) => (
              <>
                <Button disabled={busy === `participant:${participant.id}:BACKSTAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "BACKSTAGE")}>
                  Admit backstage
                </Button>
                <Button disabled={busy === `participant:${participant.id}:ON_STAGE`} onClick={() => void moveParticipant(participant.id, "ON_STAGE")}>
                  Put on stage
                </Button>
                <Button disabled={busy === `participant:${participant.id}:REMOVED`} tone="secondary" onClick={() => void moveParticipant(participant.id, "REMOVED")}>
                  Remove
                </Button>
              </>
            )}
          />
          <ParticipantColumn
            title="Backstage"
            participants={backstage}
            renderActions={(participant) => (
              <>
                <Button disabled={busy === `participant:${participant.id}:ON_STAGE`} onClick={() => void moveParticipant(participant.id, "ON_STAGE")}>
                  Bring live
                </Button>
                <Button disabled={busy === `participant:${participant.id}:GREENROOM`} tone="ghost" onClick={() => void moveParticipant(participant.id, "GREENROOM")}>
                  Return greenroom
                </Button>
                <Button disabled={busy === `participant:${participant.id}:REMOVED`} tone="secondary" onClick={() => void moveParticipant(participant.id, "REMOVED")}>
                  Remove
                </Button>
              </>
            )}
          />
          <ParticipantColumn
            title="On stage"
            participants={onStage}
            renderActions={(participant) => (
              <>
                <Button disabled={busy === `participant:${participant.id}:BACKSTAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "BACKSTAGE")}>
                  Move backstage
                </Button>
                <Button disabled={busy === `participant:${participant.id}:REMOVED`} tone="secondary" onClick={() => void moveParticipant(participant.id, "REMOVED")}>
                  Remove
                </Button>
              </>
            )}
          />
          <ParticipantColumn
            title="Removed"
            participants={removed}
            renderActions={(participant) => (
              <Button disabled={busy === `participant:${participant.id}:GREENROOM`} tone="ghost" onClick={() => void moveParticipant(participant.id, "GREENROOM")}>
                Return greenroom
              </Button>
            )}
          />
        </div>
      </details>
    </div>
  );
}

function ParticipantColumn({
  title,
  participants,
  renderActions
}: {
  title: string;
  participants: Participant[];
  renderActions: (participant: Participant) => React.ReactNode;
}) {
  return (
    <Card className="space-y-4">
      <div>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">{title}</p>
        <h2 className="mt-2 text-2xl font-semibold text-ink">{participants.length}</h2>
      </div>
      {participants.length ? (
        participants.map((participant) => (
          <div key={participant.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-semibold text-ink">{participant.displayName}</p>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${participantStateTone(participant.state)}`}>
                {formatStudioEnum(participant.state)}
              </span>
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {formatStudioEnum(participant.role)} - {participant.isReady ? "Ready" : "Not ready"}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">{renderActions(participant)}</div>
          </div>
        ))
      ) : (
        <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 p-4 text-sm text-[var(--muted)]">
          No participants in this lane yet.
        </div>
      )}
    </Card>
  );
}
