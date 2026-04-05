"use client";

import { normalizeStudioStageSceneConfig, studioLayoutLabels } from "@openstream/shared";
import clsx from "clsx";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { StudioMediaRoom } from "@/components/studio-media-room";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { type BroadcastEventSummary, formatEventEnum } from "@/lib/events";
import { mergeMediaPreferences, parseMediaPreferences, type StudioMediaSessionResponse } from "@/lib/media";
import { useSession } from "@/lib/session";
import { type StudioSnapshot, formatStudioEnum, studioSocketUrl } from "@/lib/studio";

type Participant = StudioSnapshot["participants"][number];
type Destination = { id: string; name: string; provider: string; rtmpUrl: string };
type OutputState = "planned" | "scheduled" | "standby" | "available" | "ready" | "live" | "ended" | "failed";
type RunOutputState = NonNullable<StudioSnapshot["currentRun"]>["outputs"][number]["state"];
type ProducerOutput = {
  id: string;
  isRuntime: boolean;
  lastError?: string | null;
  name: string;
  note: string;
  provider: string;
  retryCount?: number;
  runtimeState?: RunOutputState;
  state: OutputState;
};

const panel = "rounded-[24px] border border-white/8 bg-[#0f131a]";

function studioStatusClass(status: StudioSnapshot["studio"]["status"]) {
  if (status === "LIVE") return "border-red-500/30 bg-red-500/14 text-red-100";
  if (status === "REHEARSAL") return "border-amber-500/30 bg-amber-500/14 text-amber-100";
  if (status === "ENDED") return "border-white/12 bg-white/8 text-white/72";
  return "border-sky-500/30 bg-sky-500/14 text-sky-100";
}

function participantStateClass(state: Participant["state"]) {
  if (state === "ON_STAGE") return "border-emerald-500/30 bg-emerald-500/14 text-emerald-100";
  if (state === "BACKSTAGE") return "border-sky-500/30 bg-sky-500/14 text-sky-100";
  if (state === "GREENROOM") return "border-violet-500/30 bg-violet-500/14 text-violet-100";
  if (state === "REMOVED") return "border-red-500/30 bg-red-500/14 text-red-100";
  return "border-white/12 bg-white/8 text-white/72";
}

function outputStateClass(state: OutputState) {
  if (state === "failed") return "border-red-500/30 bg-red-500/14 text-red-100";
  if (state === "live") return "border-emerald-500/30 bg-emerald-500/14 text-emerald-100";
  if (state === "ready") return "border-sky-500/30 bg-sky-500/14 text-sky-100";
  if (state === "ended") return "border-white/12 bg-white/8 text-white/72";
  if (state === "standby") return "border-amber-500/30 bg-amber-500/14 text-amber-100";
  if (state === "scheduled") return "border-sky-500/30 bg-sky-500/14 text-sky-100";
  if (state === "planned") return "border-violet-500/30 bg-violet-500/14 text-violet-100";
  return "border-white/12 bg-white/8 text-white/72";
}

function outputStateLabel(state: OutputState) {
  if (state === "failed") return "Failed";
  if (state === "live") return "Live";
  if (state === "ready") return "Ready";
  if (state === "ended") return "Ended";
  if (state === "standby") return "Standby";
  if (state === "scheduled") return "Scheduled";
  if (state === "planned") return "Planned";
  return "Available";
}

function mapRunOutputState(state: RunOutputState): OutputState {
  if (state === "READY") return "ready";
  if (state === "LIVE") return "live";
  if (state === "ENDED") return "ended";
  if (state === "FAILED") return "failed";
  return "standby";
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select" || target.isContentEditable;
}

function pickFocusEvent(events: BroadcastEventSummary[]) {
  return [...events].sort((left, right) => {
    const score = (event: BroadcastEventSummary) =>
      event.status === "LIVE" ? 0 : event.status === "SCHEDULED" ? 1 : event.status === "DRAFT" ? 2 : 3;
    const priority = score(left) - score(right);
    if (priority !== 0) return priority;
    return (right.scheduledFor ?? right.updatedAt).localeCompare(left.scheduledFor ?? left.updatedAt);
  })[0] ?? null;
}

function buildOutputs(
  destinations: Destination[],
  focusEvent: BroadcastEventSummary | null,
  studioStatus: StudioSnapshot["studio"]["status"]
): ProducerOutput[] {
  const mappedIds = new Set(focusEvent?.destinations.map((item) => item.destination.id) ?? []);
  const mapped = (focusEvent?.destinations ?? []).map((item) => ({
    id: item.destination.id,
    isRuntime: false,
    name: item.destination.name,
    provider: item.destination.provider,
    note: studioStatus === "LIVE" ? "Mapped for the current show." : "Connected in the active event plan.",
    state: (studioStatus === "LIVE" ? "standby" : focusEvent?.status === "SCHEDULED" ? "scheduled" : "planned") as OutputState
  }));

  const available = destinations
    .filter((destination) => !mappedIds.has(destination.id))
    .map((destination) => ({
      id: destination.id,
      isRuntime: false,
      name: destination.name,
      provider: destination.provider,
      note: "Configured in the workspace and ready to route.",
      state: "available" as OutputState
    }));

  return [...mapped, ...available];
}

export default function StudioProducerPage() {
  const params = useParams<{ studioId: string }>();
  const searchParams = useSearchParams();
  const studioId = typeof params.studioId === "string" ? params.studioId : "";
  const { activeWorkspaceId, refresh, session } = useSession();
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [events, setEvents] = useState<BroadcastEventSummary[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [previewSceneId, setPreviewSceneId] = useState<string | null>(null);
  const autoJoin = searchParams.get("autojoin") === "1";
  const mediaPreferences = parseMediaPreferences(session?.user?.preferences);

  useEffect(() => {
    if (!studioId || !session?.memberships?.length) {
      setLoading(false);
      return;
    }

    const workspaceIds = [activeWorkspaceId, ...session.memberships.map((item) => item.workspaceId)].filter(
      (value, index, values): value is string => Boolean(value) && values.indexOf(value) === index
    );

    setLoading(true);
    setError(null);
    void (async () => {
      for (const nextWorkspaceId of workspaceIds) {
        try {
          const response = await apiFetch<StudioSnapshot>(`/workspaces/${nextWorkspaceId}/studios/${studioId}`);
          setSnapshot(response);
          setWorkspaceId(nextWorkspaceId);
          setLoading(false);
          return;
        } catch {}
      }

      setError("Studio not found in any workspace you can manage.");
      setLoading(false);
    })();
  }, [activeWorkspaceId, session?.memberships, studioId]);

  useEffect(() => {
    if (!snapshot?.studio.id) return;
    const socket = new WebSocket(studioSocketUrl(snapshot.studio.id));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as { payload?: StudioSnapshot; type?: string };
      if (message.type === "studio.snapshot" && message.payload) {
        setSnapshot(message.payload);
        setWorkspaceId(message.payload.studio.workspaceId);
      }
    };
    return () => socket.close();
  }, [snapshot?.studio.id]);

  useEffect(() => {
    if (!workspaceId) {
      setEvents([]);
      setDestinations([]);
      return;
    }

    setDataError(null);
    void Promise.all([
      apiFetch<BroadcastEventSummary[]>(`/workspaces/${workspaceId}/events`),
      apiFetch<Destination[]>(`/workspaces/${workspaceId}/destinations`)
    ])
      .then(([eventResponse, destinationResponse]) => {
        setEvents(eventResponse);
        setDestinations(destinationResponse);
      })
      .catch((requestError) => {
        setDataError(requestError instanceof Error ? requestError.message : "Unable to load plan and output context.");
      });
  }, [workspaceId]);

  const activeScene = snapshot?.scenes.find((scene) => scene.isActive) ?? snapshot?.scenes[0] ?? null;

  useEffect(() => {
    if (!snapshot?.scenes.length) {
      setPreviewSceneId(null);
      return;
    }
    setPreviewSceneId((current) => {
      if (current && snapshot.scenes.some((scene) => scene.id === current)) return current;
      return activeScene?.id ?? snapshot.scenes[0]?.id ?? null;
    });
  }, [activeScene?.id, snapshot?.scenes]);

  async function mutate(path: string, body?: unknown) {
    if (!workspaceId || !session?.csrfToken) throw new Error("Your session is missing workspace access.");
    const response = await apiFetch<StudioSnapshot>(`/workspaces/${workspaceId}/studios/${studioId}${path}`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body
    });
    setSnapshot(response);
    return response;
  }

  async function activateScene(sceneId: string) {
    setBusy(`scene:${sceneId}`);
    setError(null);
    try {
      await mutate(`/scenes/${sceneId}/activate`);
      setPreviewSceneId(sceneId);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to take the selected scene live.");
    } finally {
      setBusy(null);
    }
  }

  async function setStudioStatus(status: StudioSnapshot["studio"]["status"]) {
    setBusy(`status:${status}`);
    setError(null);
    try {
      await mutate("/status", { status });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to change studio status.");
    } finally {
      setBusy(null);
    }
  }

  async function moveParticipant(participantId: string, state: Participant["state"]) {
    setBusy(`participant:${participantId}:${state}`);
    setError(null);
    try {
      await mutate(`/participants/${participantId}/state`, { state });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update participant state.");
    } finally {
      setBusy(null);
    }
  }

  async function updateOutput(
    output: Extract<ProducerOutput, { isRuntime: true }> | ProducerOutput,
    state: RunOutputState,
    options?: {
      healthNote?: string | null;
      lastError?: string | null;
      retryCountDelta?: number;
    }
  ) {
    if (!output.isRuntime) {
      return;
    }

    setBusy(`output:${output.id}:${state}`);
    setError(null);

    try {
      await mutate(`/run/outputs/${output.id}`, {
        state,
        ...options
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update output state.");
    } finally {
      setBusy(null);
    }
  }

  async function saveMediaPreferences(nextPreferences: typeof mediaPreferences) {
    if (!session?.csrfToken || !session.user) return;
    await apiFetch("/auth/profile", {
      method: "PATCH",
      csrfToken: session.csrfToken,
      body: {
        name: session.user.name,
        preferences: mergeMediaPreferences(session.user.preferences, nextPreferences)
      }
    });
    await refresh();
  }

  async function createMediaSession(): Promise<StudioMediaSessionResponse> {
    if (!workspaceId || !session?.csrfToken) throw new Error("Your session is missing workspace access.");
    const response = await apiFetch<StudioMediaSessionResponse>(`/workspaces/${workspaceId}/studios/${studioId}/media-session`, {
      method: "POST",
      csrfToken: session.csrfToken
    });
    setSnapshot(response.snapshot);
    return response;
  }

  useEffect(() => {
    if (!snapshot?.scenes.length) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const sceneIndex = Number.parseInt(event.key, 10) - 1;
      if (!Number.isInteger(sceneIndex) || sceneIndex < 0 || sceneIndex > 8) return;
      const scene = snapshot.scenes[sceneIndex];
      if (!scene) return;
      event.preventDefault();
      if (event.shiftKey) {
        setPreviewSceneId(scene.id);
        return;
      }
      void activateScene(scene.id);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [snapshot?.scenes]);

  if (loading) return <div className="p-6 text-sm text-white/60">Loading producer console...</div>;
  if (!snapshot || !activeScene) return <div className="p-6 text-sm text-red-300">{error ?? "Producer console unavailable."}</div>;

  const previewScene = snapshot.scenes.find((scene) => scene.id === previewSceneId) ?? activeScene;
  const previewDiffers = previewScene.id !== activeScene.id;
  const greenroom = snapshot.participants.filter((item) => item.state === "GREENROOM");
  const backstage = snapshot.participants.filter((item) => item.state === "BACKSTAGE");
  const onStage = snapshot.participants.filter((item) => item.state === "ON_STAGE");
  const readyParticipants = snapshot.participants.filter((item) => item.isReady && item.state !== "LEFT" && item.state !== "REMOVED").length;
  const currentRun = snapshot.currentRun;
  const focusEvent = pickFocusEvent(events.filter((event) => event.studioId === studioId));
  const outputs = currentRun?.outputs.length
    ? currentRun.outputs.map((output) => ({
      id: output.id,
      isRuntime: true,
      lastError: output.lastError,
      name: output.name,
      provider: output.provider,
      note: output.lastError ?? output.healthNote ?? "Runtime output is tracked for this run.",
      retryCount: output.retryCount,
      runtimeState: output.state,
      state: mapRunOutputState(output.state)
    }))
    : buildOutputs(destinations, focusEvent, snapshot.studio.status);

  return (
    <div className="min-h-screen bg-[#090c12] text-white">
      <div className="mx-auto max-w-[1500px] px-4 py-5 lg:px-6">
        <div className={`${panel} p-5`}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/45">Producer</p>
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${studioStatusClass(snapshot.studio.status)}`}>
                  {formatStudioEnum(snapshot.studio.status)}
                </span>
              </div>
              <h1 className="mt-3 text-3xl font-semibold text-white">{snapshot.studio.name}</h1>
              <p className="mt-3 text-sm leading-6 text-white/58">
                This view is now intentionally quieter: scene rail on the left, live surface in the middle, transport and guest moves on the right.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Stat label="Ready" value={readyParticipants} />
              <Stat label="On stage" value={onStage.length} />
              <Stat label="Outputs" value={outputs.filter((item) => item.state !== "available").length} />
              <Stat label="Guests" value={snapshot.stats.participantCount} />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/app/studios/${studioId}`}><Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" tone="ghost">Studio entry</Button></Link>
            <Link href={`/app/studios/${studioId}/stage`}><Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" tone="ghost">Stage editor</Button></Link>
            <Link href={`/app/studios/${studioId}/preflight`}><Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" tone="ghost">Devices</Button></Link>
            <Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>Rehearsal</Button>
            <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>Go live</Button>
            <Button className="border-white/10 bg-white/12 text-white hover:bg-white/16" disabled={busy === "status:ENDED"} tone="secondary" onClick={() => void setStudioStatus("ENDED")}>End show</Button>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {dataError ? <Notice tone="warning">{dataError}</Notice> : null}
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[270px_minmax(0,1fr)_360px]">
          <div className={`${panel} p-4`}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Scenes</p>
                <p className="mt-1 text-sm text-white/55">{snapshot.scenes.length} layouts ready</p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/6 px-3 py-1.5 text-[11px] text-white/62">{formatStudioEnum(snapshot.studio.status)}</span>
            </div>

            <div className="mt-4 space-y-2">
              {snapshot.scenes.map((scene, index) => (
                <div key={scene.id} className={clsx("rounded-[18px] border p-3", previewScene.id === scene.id ? "border-[#4673ff] bg-[#18213e]" : "border-white/8 bg-[#121722]")}>
                  <button className="w-full text-left" onClick={() => setPreviewSceneId(scene.id)} type="button">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white">{index + 1}. {scene.name}</p>
                        <p className="mt-1 text-xs text-white/50">{studioLayoutLabels[scene.layout]}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        {scene.isActive ? <Pill tone="live">Program</Pill> : null}
                        {previewScene.id === scene.id && !scene.isActive ? <Pill tone="preview">Preview</Pill> : null}
                      </div>
                    </div>
                  </button>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-[11px] text-white/42">Shift + {index + 1}</span>
                    <Button className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === `scene:${scene.id}` || scene.isActive} tone="ghost" onClick={() => void activateScene(scene.id)}>
                      {scene.isActive ? "Live" : "Take"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <SceneCard label="Program" scene={activeScene} snapshot={snapshot} tone="program" />
            {previewDiffers ? (
              <SceneCard
                action={<Button className="border-white/10 bg-[#3569ff] text-white hover:bg-[#4673ff]" disabled={busy === `scene:${previewScene.id}`} onClick={() => void activateScene(previewScene.id)}>Take preview live</Button>}
                label="Preview"
                scene={previewScene}
                snapshot={snapshot}
                tone="preview"
              />
            ) : (
              <div className={`${panel} p-5`}>
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Preview</p>
                <h2 className="mt-2 text-xl font-semibold text-white">Preview is synced</h2>
                <p className="mt-2 text-sm leading-6 text-white/55">Pick a scene from the rail to arm the next shot without duplicating the full stage view.</p>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className={`${panel} p-5`}>
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">{currentRun ? "Current run" : "Run plan"}</p>
                <h2 className="mt-2 text-xl font-semibold text-white">{currentRun?.event?.title ?? focusEvent?.title ?? "No linked event yet"}</h2>
                <p className="mt-2 text-sm leading-6 text-white/55">
                  {currentRun
                    ? `${formatStudioEnum(currentRun.status)} / ${currentRun.outputs.length} runtime outputs / started ${new Date(currentRun.startedAt).toLocaleString()}`
                    : focusEvent
                      ? `${formatEventEnum(focusEvent.status)} / ${focusEvent.destinationCount} outputs / ${focusEvent.scheduledFor ? new Date(focusEvent.scheduledFor).toLocaleString() : "No scheduled time"}`
                      : "Link this studio to an event so destinations and schedule are readable before you go live."}
                </p>
                {currentRun?.timeline.length ? (
                  <div className="mt-4 space-y-2">
                    {currentRun.timeline.slice(0, 3).map((entry) => (
                      <div key={entry.id} className="rounded-[16px] border border-white/8 bg-[#121722] p-3">
                        <p className="text-sm font-medium text-white">{entry.message}</p>
                        <p className="mt-1 text-xs text-white/45">{new Date(entry.occurredAt).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href={currentRun?.event ? `/app/events/${currentRun.event.id}` : focusEvent ? `/app/events/${focusEvent.id}` : "/app/events"}><Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" tone="ghost">{currentRun?.event || focusEvent ? "Open event" : "Create event"}</Button></Link>
                  <Link href="/app/events"><Button className="border-white/10 bg-white/8 text-white hover:bg-white/12" tone="ghost">All events</Button></Link>
                </div>
              </div>

              <div className={`${panel} p-5`}>
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Outputs</p>
                <div className="mt-3 space-y-3">
                  {outputs.length ? outputs.map((output) => (
                    <div key={output.id} className="rounded-[18px] border border-white/8 bg-[#121722] p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-white">{output.name}</p>
                          <p className="mt-1 text-xs uppercase tracking-[0.2em] text-white/42">{output.provider.replaceAll("_", " ")}</p>
                        </div>
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] ${outputStateClass(output.state)}`}>{outputStateLabel(output.state)}</span>
                      </div>
                      <p className="mt-2 text-sm text-white/55">{output.note}</p>
                      {output.isRuntime ? (
                        <>
                          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-white/45">
                            <span>Retries {output.retryCount ?? 0}</span>
                            <span>{output.runtimeState?.replaceAll("_", " ")}</span>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {output.runtimeState !== "LIVE" ? (
                              <Button
                                className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12"
                                disabled={busy === `output:${output.id}:LIVE`}
                                tone="ghost"
                                onClick={() => void updateOutput(output, "LIVE", { healthNote: "Streaming cleanly.", lastError: null })}
                              >
                                Mark live
                              </Button>
                            ) : null}
                            {output.runtimeState !== "STANDBY" ? (
                              <Button
                                className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12"
                                disabled={busy === `output:${output.id}:STANDBY`}
                                tone="ghost"
                                onClick={() => void updateOutput(output, "STANDBY", { healthNote: "Standing by for live egress.", lastError: null })}
                              >
                                Standby
                              </Button>
                            ) : null}
                            <Button
                              className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12"
                              disabled={busy === `output:${output.id}:STANDBY`}
                              tone="ghost"
                              onClick={() =>
                                void updateOutput(output, "STANDBY", {
                                  healthNote: "Retry requested from the producer console.",
                                  lastError: null,
                                  retryCountDelta: 1
                                })
                              }
                            >
                              Retry
                            </Button>
                            {output.runtimeState !== "FAILED" ? (
                              <Button
                                className="border-red-500/30 bg-red-500/10 px-3 text-red-100 hover:bg-red-500/16"
                                disabled={busy === `output:${output.id}:FAILED`}
                                tone="ghost"
                                onClick={() =>
                                  void updateOutput(output, "FAILED", {
                                    healthNote: "Operator flagged a delivery problem.",
                                    lastError: "Delivery check failed."
                                  })
                                }
                              >
                                Flag issue
                              </Button>
                            ) : null}
                            {output.runtimeState !== "ENDED" ? (
                              <Button
                                className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12"
                                disabled={busy === `output:${output.id}:ENDED`}
                                tone="ghost"
                                onClick={() => void updateOutput(output, "ENDED", { healthNote: "Output stopped from the producer console.", lastError: null })}
                              >
                                End
                              </Button>
                            ) : null}
                          </div>
                        </>
                      ) : null}
                    </div>
                  )) : <p className="text-sm text-white/55">Configure outputs to show routing context here.</p>}
                </div>
                {currentRun?.timeline.length ? (
                  <p className="mt-3 text-xs text-white/42">{currentRun.timeline.length} recent runtime events are attached to this run.</p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className={`${panel} p-4`}>
              <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Control dock</p>
              <p className="mt-1 text-sm text-white/55">Transport, devices, and local preview stay here.</p>
              <div className="mt-4">
                <StudioMediaRoom
                  autoJoin={autoJoin}
                  connectLabel="Enter control dock"
                  description="Primary transport and device controls for the producer console."
                  fetchMediaSession={createMediaSession}
                  initialPreferences={mediaPreferences}
                  onPreferencesChange={saveMediaPreferences}
                  onSnapshot={(nextSnapshot) => setSnapshot(nextSnapshot)}
                  preflightHref={`/app/studios/${studioId}/preflight`}
                  snapshot={snapshot}
                  title="Producer dock"
                  variant="dock"
                />
              </div>
            </div>

            <div className={`${panel} p-4`}>
              <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Guest lanes</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
                <SmallStat label="Greenroom" value={greenroom.length} />
                <SmallStat label="Backstage" value={backstage.length} />
                <SmallStat label="On stage" value={onStage.length} />
              </div>

              <div className="mt-4 space-y-3">
                <LaneCard
                  emptyLabel="No one is waiting in the greenroom."
                  participants={greenroom}
                  renderActions={(participant) => (
                    <>
                      <Button className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === `participant:${participant.id}:BACKSTAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "BACKSTAGE")}>Admit backstage</Button>
                      <Button className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === `participant:${participant.id}:ON_STAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "ON_STAGE")}>Bring live</Button>
                    </>
                  )}
                  title="Greenroom"
                />
                <LaneCard
                  emptyLabel="No one is staged backstage."
                  participants={backstage}
                  renderActions={(participant) => (
                    <>
                      <Button className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === `participant:${participant.id}:ON_STAGE`} tone="ghost" onClick={() => void moveParticipant(participant.id, "ON_STAGE")}>Take on stage</Button>
                      <Button className="border-white/10 bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === `participant:${participant.id}:GREENROOM`} tone="ghost" onClick={() => void moveParticipant(participant.id, "GREENROOM")}>Return greenroom</Button>
                    </>
                  )}
                  title="Backstage"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-full border border-white/10 bg-white/6 px-3 py-2 text-white/72"><span className="uppercase tracking-[0.2em] text-white/42">{label}</span><span className="ml-2 font-semibold text-white">{value}</span></div>;
}

function SmallStat({ label, value }: { label: string; value: number }) {
  return <div className="rounded-[18px] border border-white/8 bg-[#121722] p-4"><p className="text-[11px] uppercase tracking-[0.2em] text-white/42">{label}</p><p className="mt-2 text-xl font-semibold text-white">{value}</p></div>;
}

function Pill({ children, tone }: { children: React.ReactNode; tone: "live" | "preview" }) {
  return <span className={clsx("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium", tone === "live" ? "bg-red-500/18 text-red-100" : "bg-sky-500/18 text-sky-100")}>{children}</span>;
}

function SceneCard({ action, label, scene, snapshot, tone }: { action?: React.ReactNode; label: string; scene: StudioSnapshot["scenes"][number]; snapshot: StudioSnapshot; tone: "program" | "preview" }) {
  const config = normalizeStudioStageSceneConfig(scene.layout, scene.config);
  const assigned = config.slots.map((slot) => slot.participantId ? snapshot.participants.find((item) => item.id === slot.participantId)?.displayName ?? null : null).filter((value): value is string => Boolean(value));
  return (
    <div className={`${panel} p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">{label}</p>
          <h2 className="mt-2 text-xl font-semibold text-white">{scene.name}</h2>
          <p className="mt-2 text-sm text-white/55">{studioLayoutLabels[scene.layout]} / {assigned.length} assigned sources</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={clsx("rounded-full px-3 py-1 text-[11px] uppercase tracking-[0.25em]", tone === "program" ? "bg-red-500/22 text-red-100" : "bg-sky-500/22 text-sky-100")}>{tone}</span>
          {action}
        </div>
      </div>
      <div className="mt-4 rounded-[20px] border border-white/8 bg-[linear-gradient(180deg,#171c25_0%,#10141b_100%)] p-4">
        <div className="flex flex-wrap gap-2">
          {assigned.length ? assigned.map((name) => <span key={`${scene.id}-${name}`} className="rounded-full border border-white/10 bg-white/6 px-3 py-1 text-sm text-white">{name}</span>) : <span className="text-sm text-white/55">No sources assigned yet. Open the stage editor to place guests and inputs.</span>}
        </div>
      </div>
    </div>
  );
}

function LaneCard({ emptyLabel, participants, renderActions, title }: { emptyLabel: string; participants: Participant[]; renderActions: (participant: Participant) => React.ReactNode; title: string }) {
  return (
    <div className="rounded-[18px] border border-white/8 bg-[#121722] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-white">{title}</p>
        <span className="rounded-full border border-white/10 bg-white/6 px-2.5 py-1 text-[11px] text-white/62">{participants.length}</span>
      </div>
      <div className="mt-3 space-y-3">
        {participants.length ? participants.map((participant) => (
          <div key={participant.id} className="rounded-[16px] border border-white/8 bg-[#151b26] p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{participant.displayName}</p>
                <p className="mt-1 text-xs text-white/50">{formatStudioEnum(participant.role)} / {participant.isReady ? "Ready" : "Needs setup"}</p>
              </div>
              <span className={`inline-flex rounded-full px-2 py-1 text-[11px] ${participantStateClass(participant.state)}`}>{formatStudioEnum(participant.state)}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">{renderActions(participant)}</div>
          </div>
        )) : <div className="rounded-[16px] border border-dashed border-white/10 bg-[#151b26] p-3 text-sm text-white/50">{emptyLabel}</div>}
      </div>
    </div>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone: "error" | "warning" }) {
  return <div className={clsx("rounded-[18px] border px-4 py-3 text-sm", tone === "error" ? "border-red-500/30 bg-red-500/10 text-red-100" : "border-amber-500/30 bg-amber-500/10 text-amber-100")}>{children}</div>;
}
