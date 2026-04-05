"use client";

import {
  assignParticipantsToStageSlots,
  normalizeStudioStageSceneConfig,
  studioLayoutLabels,
  studioStageBackgroundLabels,
  studioStageSlotShapes,
  type StudioLayoutValue,
  type StudioStageSceneConfig,
  type StudioStageSlot
} from "@openstream/shared";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { type DragEvent, type FormEvent, useEffect, useRef, useState } from "react";

import { StudioMediaRoom, type StudioMediaFeed } from "@/components/studio-media-room";
import { Button, Field, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { mergeMediaPreferences, parseMediaPreferences, type StudioMediaSessionResponse } from "@/lib/media";
import { useSession } from "@/lib/session";
import { type StudioSnapshot, formatStudioEnum, studioSocketUrl } from "@/lib/studio";

type Participant = StudioSnapshot["participants"][number];
type StagePanel = "guests" | "invites" | "style";
type StagePublishedFeed = StudioMediaFeed & { participantId: string };

function backgroundClasses(background: StudioStageSceneConfig["background"]) {
  if (background === "linen") {
    return "bg-[linear-gradient(135deg,#d8d1c6_0%,#b9b0a2_45%,#7f7668_100%)]";
  }

  if (background === "signal") {
    return "bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.14),transparent_26%),linear-gradient(135deg,#7f1d1d_0%,#b91c1c_42%,#f97316_100%)]";
  }

  if (background === "midnight") {
    return "bg-[radial-gradient(circle_at_top,_rgba(96,165,250,0.22),transparent_28%),linear-gradient(135deg,#0f172a_0%,#172554_40%,#1d4ed8_100%)]";
  }

  return "bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.1),transparent_24%),linear-gradient(135deg,#101418_0%,#171b22_48%,#232933_100%)]";
}

function assignParticipantToSlot(config: StudioStageSceneConfig, slotId: string, participantId: string) {
  const cleared = config.slots.map((slot) => (slot.participantId === participantId ? { ...slot, participantId: null } : slot));
  return {
    ...config,
    slots: cleared.map((slot) => (slot.id === slotId ? { ...slot, participantId } : slot))
  } satisfies StudioStageSceneConfig;
}

function clearSlot(config: StudioStageSceneConfig, slotId: string) {
  return {
    ...config,
    slots: config.slots.map((slot) => (slot.id === slotId ? { ...slot, participantId: null } : slot))
  } satisfies StudioStageSceneConfig;
}

function updateSlotShape(config: StudioStageSceneConfig, slotId: string, shape: StudioStageSlot["shape"]) {
  return {
    ...config,
    slots: config.slots.map((slot) => (slot.id === slotId ? { ...slot, shape } : slot))
  } satisfies StudioStageSceneConfig;
}

function studioStatusBadgeClass(status: StudioSnapshot["studio"]["status"]) {
  if (status === "LIVE") {
    return "border border-red-500/30 bg-red-500/14 text-red-100";
  }

  if (status === "REHEARSAL") {
    return "border border-amber-500/30 bg-amber-500/14 text-amber-100";
  }

  if (status === "ENDED") {
    return "border border-white/12 bg-white/8 text-white/72";
  }

  return "border border-sky-500/30 bg-sky-500/14 text-sky-100";
}

function participantStateBadgeClass(state: Participant["state"]) {
  if (state === "ON_STAGE") {
    return "border border-emerald-500/30 bg-emerald-500/14 text-emerald-100";
  }

  if (state === "BACKSTAGE") {
    return "border border-sky-500/30 bg-sky-500/14 text-sky-100";
  }

  if (state === "GREENROOM") {
    return "border border-violet-500/30 bg-violet-500/14 text-violet-100";
  }

  if (state === "REMOVED") {
    return "border border-red-500/30 bg-red-500/14 text-red-100";
  }

  return "border border-white/12 bg-white/8 text-white/72";
}

function removeParticipantFromSlots(config: StudioStageSceneConfig, participantId: string) {
  return {
    ...config,
    slots: config.slots.map((slot) => (slot.participantId === participantId ? { ...slot, participantId: null } : slot))
  } satisfies StudioStageSceneConfig;
}

function remapLayout(config: StudioStageSceneConfig, layout: StudioLayoutValue) {
  const participantIds = config.slots.map((slot) => slot.participantId).filter((value): value is string => Boolean(value));
  const nextConfig = assignParticipantsToStageSlots(normalizeStudioStageSceneConfig(layout, {}), participantIds);

  return {
    ...nextConfig,
    background: config.background,
    showLabels: config.showLabels
  } satisfies StudioStageSceneConfig;
}

function formatSlotLabel(slotId: string) {
  return slotId.replace("slot-", "Shot ");
}

function findActiveSceneDraft(sourceSnapshot: StudioSnapshot | null, sceneId: string) {
  if (!sourceSnapshot) {
    return null;
  }

  const scene = sourceSnapshot.scenes.find((entry) => entry.id === sceneId);
  if (!scene) {
    return null;
  }

  return {
    config: normalizeStudioStageSceneConfig(scene.layout, scene.config),
    scene
  };
}

function resolveTargetSlotId(config: StudioStageSceneConfig, selectedSlotId: string | null, participantId: string) {
  const explicitSlot = selectedSlotId && config.slots.some((slot) => slot.id === selectedSlotId) ? selectedSlotId : null;
  if (explicitSlot) {
    return explicitSlot;
  }

  return (
    config.slots.find((slot) => slot.participantId === participantId)?.id ??
    config.slots.find((slot) => !slot.participantId)?.id ??
    config.slots[0]?.id ??
    null
  );
}

function studioStatusSummary(status: StudioSnapshot["studio"]["status"]) {
  if (status === "LIVE") {
    return "On air";
  }

  if (status === "REHEARSAL") {
    return "In rehearsal";
  }

  if (status === "ENDED") {
    return "Show ended";
  }

  return "Stage draft";
}

export default function StudioStagePage() {
  const params = useParams<{ studioId: string }>();
  const searchParams = useSearchParams();
  const studioId = typeof params.studioId === "string" ? params.studioId : "";
  const { activeWorkspaceId, refresh, session } = useSession();
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [resolvedWorkspaceId, setResolvedWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<StudioStageSceneConfig | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<StagePanel>("guests");
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [publishedFeeds, setPublishedFeeds] = useState<StagePublishedFeed[]>([]);
  const snapshotRef = useRef<StudioSnapshot | null>(null);
  const draftRef = useRef<StudioStageSceneConfig | null>(null);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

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

  const activeScene = snapshot?.scenes.find((scene) => scene.isActive) ?? snapshot?.scenes[0] ?? null;

  useEffect(() => {
    if (!activeScene) {
      setDraft(null);
      setSelectedSlotId(null);
      return;
    }

    const nextDraft = normalizeStudioStageSceneConfig(activeScene.layout, activeScene.config);
    setDraft(nextDraft);
    setSelectedSlotId((currentSlotId) =>
      currentSlotId && nextDraft.slots.some((slot) => slot.id === currentSlotId) ? currentSlotId : nextDraft.slots[0]?.id ?? null
    );
  }, [activeScene?.config, activeScene?.id, activeScene?.layout]);

  const autoJoin = searchParams.get("autojoin") === "1";
  const mediaPreferences = parseMediaPreferences(session?.user?.preferences);

  async function mutate(path: string, body?: unknown) {
    if (!resolvedWorkspaceId || !session?.csrfToken) {
      throw new Error("Your session is missing workspace access.");
    }

    const response = await apiFetch<StudioSnapshot>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}${path}`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body
    });
    setSnapshot(response);
    return response;
  }

  async function saveScene(config: StudioStageSceneConfig, layout?: StudioLayoutValue) {
    if (!activeScene || !resolvedWorkspaceId || !session?.csrfToken) {
      return;
    }

    const previous = draft;
    setDraft(config);
    setBusy("scene");
    setError(null);

    try {
      const response = await apiFetch<StudioSnapshot>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}/scenes/${activeScene.id}/config`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: { config, layout }
      });
      setSnapshot(response);
    } catch (submitError) {
      setDraft(previous);
      setError(submitError instanceof Error ? submitError.message : "Unable to save stage.");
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

  async function saveMediaPreferences(nextPreferences: typeof mediaPreferences) {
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
  }

  async function createMediaSession(): Promise<StudioMediaSessionResponse> {
    if (!resolvedWorkspaceId || !session?.csrfToken) {
      throw new Error("Your session is missing workspace access.");
    }

    const response = await apiFetch<StudioMediaSessionResponse>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}/media-session`, {
      method: "POST",
      csrfToken: session.csrfToken
    });
    setSnapshot(response.snapshot);
    return response;
  }

  async function handleCreateScene() {
    if (!snapshot || !activeScene) {
      return;
    }

    setBusy("scene:create");
    setError(null);

    try {
      const existingIds = new Set(snapshot.scenes.map((scene) => scene.id));
      const nextSnapshot = await mutate("/scenes", {
        name: `Scene ${snapshot.scenes.length + 1}`,
        layout: activeScene.layout
      });
      const createdScene = nextSnapshot.scenes.find((scene) => !existingIds.has(scene.id)) ?? nextSnapshot.scenes.at(-1);
      if (createdScene) {
        await mutate(`/scenes/${createdScene.id}/activate`);
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create a scene.");
    } finally {
      setBusy(null);
    }
  }

  async function handleDuplicateScene() {
    if (!snapshot || !activeScene) {
      return;
    }

    setBusy("scene:duplicate");
    setError(null);

    try {
      const existingIds = new Set(snapshot.scenes.map((scene) => scene.id));
      const nextSnapshot = await mutate(`/scenes/${activeScene.id}/duplicate`);
      const duplicatedScene = nextSnapshot.scenes.find((scene) => !existingIds.has(scene.id)) ?? nextSnapshot.scenes.at(-1);
      if (duplicatedScene) {
        await mutate(`/scenes/${duplicatedScene.id}/activate`);
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to duplicate the selected scene.");
    } finally {
      setBusy(null);
    }
  }

  async function createInvite(event: FormEvent<HTMLFormElement>) {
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
      setActivePanel("invites");
      const nextSnapshot = await apiFetch<StudioSnapshot>(`/workspaces/${resolvedWorkspaceId}/studios/${studioId}`);
      setSnapshot(nextSnapshot);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create invite.");
    } finally {
      setBusy(null);
    }
  }

  async function moveParticipant(participant: Participant, state: Participant["state"]) {
    if (!activeScene) {
      return;
    }

    setBusy(`participant:${participant.id}:${state}`);
    setError(null);

    try {
      const nextSnapshot = await mutate(`/participants/${participant.id}/state`, { state });

      if (state !== "ON_STAGE") {
        const latestScene = findActiveSceneDraft(nextSnapshot, activeScene.id);
        if (latestScene?.config.slots.some((slot) => slot.participantId === participant.id)) {
          await saveScene(removeParticipantFromSlots(latestScene.config, participant.id), latestScene.scene.layout);
        }
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update participant state.");
    } finally {
      setBusy(null);
    }
  }

  async function assignParticipantToShot(participant: Participant, requestedSlotId?: string | null) {
    if (!activeScene) {
      return;
    }

    let workingSnapshot = snapshotRef.current;

    if (participant.state !== "ON_STAGE") {
      try {
        workingSnapshot = await mutate(`/participants/${participant.id}/state`, { state: "ON_STAGE" });
      } catch (submitError) {
        setError(submitError instanceof Error ? submitError.message : "Unable to move the source on stage.");
        return;
      }
    }

    const latestScene = findActiveSceneDraft(workingSnapshot ?? snapshotRef.current, activeScene.id);
    const latestConfig = latestScene?.config ?? draftRef.current;
    const slotId = latestConfig ? resolveTargetSlotId(latestConfig, requestedSlotId ?? selectedSlotId, participant.id) : null;
    if (!latestConfig || !slotId) {
      return;
    }

    setSelectedSlotId(slotId);
    setActivePanel("style");
    await saveScene(assignParticipantToSlot(latestConfig, slotId, participant.id), latestScene?.scene.layout);
  }

  async function handleDrop(slotId: string, event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!snapshot) {
      return;
    }

    const participantId = event.dataTransfer.getData("text/openstream-participant");
    const participant = snapshot.participants.find((entry) => entry.id === participantId);
    if (!participant || participant.state === "LEFT" || participant.state === "REMOVED") {
      return;
    }

    await assignParticipantToShot(participant, slotId);
  }

  if (loading) {
    return <div className="p-6 text-sm text-white/60">Loading stage...</div>;
  }

  if (!snapshot || !activeScene || !draft) {
    return <div className="p-6 text-sm text-red-300">{error ?? "Stage unavailable."}</div>;
  }

  const onStage = snapshot.participants.filter((participant) => participant.state === "ON_STAGE");
  const backstage = snapshot.participants.filter((participant) => participant.state === "BACKSTAGE");
  const greenroom = snapshot.participants.filter((participant) => participant.state === "GREENROOM");
  const activeInvites = snapshot.invites.filter((invite) => invite.isActive);
  const readyParticipants = snapshot.participants.filter(
    (participant) => participant.isReady && participant.state !== "LEFT" && participant.state !== "REMOVED"
  ).length;
  const selectedSlot = draft.slots.find((slot) => slot.id === selectedSlotId) ?? draft.slots[0] ?? null;
  const selectedParticipant = selectedSlot?.participantId
    ? snapshot.participants.find((participant) => participant.id === selectedSlot.participantId) ?? null
    : null;
  const liveSources = [...onStage, ...backstage];
  const selectedSlotLabel = selectedSlot ? formatSlotLabel(selectedSlot.id) : "Selected shot";
  const publishedFeedMap = new Map(
    publishedFeeds
      .filter((feed): feed is StagePublishedFeed => Boolean(feed.participantId))
      .map((feed) => [feed.participantId, feed] as const)
  );

  return (
    <div className="min-h-screen bg-[#090c12] text-white">
      <div className="border-b border-white/8 bg-[#0d1016]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-4 lg:px-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.35em] text-white/45">OpenStream Studio</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold text-white">{snapshot.studio.name}</h1>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${studioStatusBadgeClass(snapshot.studio.status)}`}>
                {formatStudioEnum(snapshot.studio.status)}
              </span>
            </div>
            <p className="mt-2 text-sm text-white/50">
              {snapshot.studio.description ?? "Stage-first production shell for scenes, guests, invites, and browser media."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StageCount label="On stage" value={snapshot.stats.onStageCount} />
            <StageCount label="Backstage" value={snapshot.stats.backstageCount} />
            <StageCount label="Greenroom" value={snapshot.stats.greenroomCount} />
            <StageCount label="Invites" value={activeInvites.length} />
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href={`/app/studios/${studioId}`}>
              <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost">
                Control room
              </Button>
            </Link>
            <Link href={`/app/studios/${studioId}/preflight`}>
              <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost">
                Devices
              </Button>
            </Link>
            <Button className="bg-white/8 text-white hover:bg-white/12" disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>
              Rehearsal
            </Button>
            <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>
              Go live
            </Button>
            <Button className="border-white/10 bg-white/12 text-white hover:bg-white/16" disabled={busy === "status:ENDED"} tone="secondary" onClick={() => void setStudioStatus("ENDED")}>
              End show
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1600px] px-4 py-4 lg:px-6">
        {error ? <div className="mb-4 rounded-[18px] border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div> : null}

        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_360px]">
          <div className="rounded-[26px] border border-white/8 bg-[#0f131a] p-3">
            <div className="mb-3 flex items-center justify-between gap-3 px-1">
              <div>
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Scenes</p>
                <p className="mt-1 text-sm text-white/55">{snapshot.scenes.length} ready to switch</p>
              </div>
              <Button className="bg-white/8 px-3 text-white hover:bg-white/12" disabled={busy === "scene:create"} tone="ghost" onClick={() => void handleCreateScene()}>
                {busy === "scene:create" ? "Adding..." : "+ Scene"}
              </Button>
            </div>
            <div className="space-y-2">
              {snapshot.scenes.map((scene) => (
                <button
                  key={scene.id}
                  className={`w-full rounded-[20px] border p-3 text-left transition ${
                    scene.id === activeScene.id ? "border-[#4673ff] bg-[#1b2750]" : "border-white/8 bg-[#141922] hover:border-white/14 hover:bg-[#171d28]"
                  }`}
                  onClick={() => void mutate(`/scenes/${scene.id}/activate`)}
                  type="button"
                >
                  <div className="aspect-video rounded-[14px] border border-white/8 bg-[linear-gradient(180deg,#1b2230_0%,#0e1219_100%)]" />
                  <p className="mt-3 text-sm font-semibold text-white">{scene.name}</p>
                  <p className="mt-1 text-xs text-white/50">{studioLayoutLabels[scene.layout]}</p>
                </button>
              ))}
            </div>
            <Button className="mt-3 w-full bg-white/8 text-white hover:bg-white/12" disabled={busy === "scene:duplicate"} tone="ghost" onClick={() => void handleDuplicateScene()}>
              {busy === "scene:duplicate" ? "Duplicating..." : "Duplicate selected scene"}
            </Button>
          </div>

          <div className="space-y-4">
            <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Stage</p>
                  <h2 className="mt-2 text-2xl font-semibold text-white">{activeScene.name}</h2>
                  <p className="mt-2 text-sm text-white/55">Preview in the center, layouts below, guests and invites on the rail.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="bg-white/8 text-white hover:bg-white/12"
                    tone="ghost"
                    onClick={() =>
                      void saveScene(
                        assignParticipantsToStageSlots(
                          normalizeStudioStageSceneConfig(activeScene.layout, {
                            background: draft.background,
                            showLabels: draft.showLabels
                          }),
                          onStage.map((participant) => participant.id)
                        )
                      )
                    }
                  >
                    Autofill stage
                  </Button>
                  <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost" onClick={() => setActivePanel("invites")}>
                    Invite guest
                  </Button>
                </div>
              </div>

            <div className={`mt-4 relative aspect-video overflow-hidden rounded-[28px] border border-white/8 ${backgroundClasses(draft.background)}`}>
              <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-[linear-gradient(180deg,rgba(0,0,0,0.45),transparent)] px-4 py-4">
                <span className="rounded-full bg-black/35 px-3 py-1 text-[11px] uppercase tracking-[0.3em] text-white/68">Program preview</span>
                <span className="rounded-full bg-black/35 px-3 py-1 text-[11px] text-white/68">{studioLayoutLabels[activeScene.layout]}</span>
              </div>
              {draft.slots.map((slot) => {
                const participant = slot.participantId ? snapshot.participants.find((entry) => entry.id === slot.participantId) ?? null : null;
                const feed = participant ? publishedFeedMap.get(participant.id) ?? null : null;
                return (
                  <button
                    key={slot.id}
                    className={`absolute overflow-hidden border transition ${
                      selectedSlotId === slot.id ? "border-white bg-white/12" : "border-white/18 bg-black/22 hover:border-white/30"
                    } ${slot.shape === "circle" ? "rounded-full" : slot.shape === "square" ? "rounded-md" : "rounded-[18px]"}`}
                    onClick={() => {
                      setSelectedSlotId(slot.id);
                      setActivePanel("style");
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => void handleDrop(slot.id, event)}
                    style={{ height: `${slot.h}%`, left: `${slot.x}%`, top: `${slot.y}%`, width: `${slot.w}%`, zIndex: slot.z }}
                    type="button"
                  >
                    <StageSlotPreview
                      feed={feed}
                      participant={participant}
                      showLabel={draft.showLabels}
                      slotLabel={formatSlotLabel(slot.id)}
                    />
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
                {Object.entries(studioLayoutLabels).map(([value, label]) => (
                  <button
                    key={value}
                    className={`rounded-full px-3 py-2 text-sm transition ${activeScene.layout === value ? "bg-[#3569ff] text-white" : "bg-white/6 text-white/72 hover:bg-white/10"}`}
                    onClick={() => void saveScene(remapLayout(draft, value as StudioLayoutValue), value as StudioLayoutValue)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Live controls</p>
                    <h3 className="mt-2 text-xl font-semibold text-white">Run the show from one strip</h3>
                    <p className="mt-2 text-sm text-white/55">Use show state, labels, outputs, and invites without leaving the stage route.</p>
                  </div>
                  <div className="rounded-full border border-white/10 bg-white/6 px-3 py-2 text-xs uppercase tracking-[0.2em] text-white/65">
                    {studioStatusSummary(snapshot.studio.status)}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button className="bg-white/8 text-white hover:bg-white/12" disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>
                    Rehearsal
                  </Button>
                  <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>
                    Go live
                  </Button>
                  <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide name labels" : "Show name labels"}
                  </Button>
                  <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost" onClick={() => setActivePanel("invites")}>
                    Open invites
                  </Button>
                  <Link href="/app/destinations">
                    <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost">
                      Outputs
                    </Button>
                  </Link>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <ProductionStatCard detail="Scene activation currently cuts directly between layouts." label="Scene switching" value="Cut live" />
                  <ProductionStatCard detail="Ready guests can move straight from the rail to the stage." label="Guests ready" value={String(readyParticipants)} />
                  <ProductionStatCard detail="Destination connectors live on the shared outputs page." label="Outputs" value="Manage" />
                  <ProductionStatCard detail="Cloud recording is planned for a later media slice." label="Recording" value="Planned" />
                </div>
              </div>

              <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Control dock</p>
                  <p className="mt-1 text-sm text-white/55">Primary live controls stay pinned beside the program preview.</p>
                </div>
                <div className="mt-4">
                  <StudioMediaRoom
                    autoJoin={autoJoin}
                    connectLabel="Enter studio"
                    description="Primary live controls"
                    fetchMediaSession={createMediaSession}
                    initialPreferences={mediaPreferences}
                    onPublishedFeedsChange={(feeds) =>
                      setPublishedFeeds(feeds.filter((feed): feed is StagePublishedFeed => Boolean(feed.participantId)))
                    }
                    onPreferencesChange={saveMediaPreferences}
                    onSnapshot={(nextSnapshot) => setSnapshot(nextSnapshot)}
                    preflightHref={`/app/studios/${studioId}/preflight`}
                    snapshot={snapshot}
                    title="Control dock"
                    variant="controlDock"
                  />
                </div>
              </div>
            </div>
            </div>

            <div className="hidden rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Sources</p>
                  <p className="mt-1 text-sm text-white/55">Drag these onto the stage or use the controls to prepare each source.</p>
                </div>
                {selectedSlot ? <div className="rounded-full border border-white/10 bg-white/6 px-3 py-2 text-xs text-white/70">Selected: {selectedSlot.id.replace("slot-", "Shot ")}</div> : null}
              </div>
              <div className="mb-3 grid gap-3 md:grid-cols-[180px_180px_auto]">
                <Select className="border-white/10 bg-[#151922] text-white" label="Background" value={draft.background} onChange={(event) => void saveScene({ ...draft, background: event.target.value as StudioStageSceneConfig["background"] })}>
                  {Object.entries(studioStageBackgroundLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                <Select className="border-white/10 bg-[#151922] text-white" label="Frame shape" value={selectedSlot?.shape ?? "rounded"} onChange={(event) => selectedSlot ? void saveScene(updateSlotShape(draft, selectedSlot.id, event.target.value as StudioStageSlot["shape"])) : undefined}>
                  {studioStageSlotShapes.map((shape) => <option key={shape} value={shape}>{shape}</option>)}
                </Select>
                <div className="flex items-end">
                  <Button className="bg-white/10 text-white hover:bg-white/16" tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide labels" : "Show labels"}
                  </Button>
                </div>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-2">
                {[...onStage, ...backstage].map((participant) => (
                  <div
                    key={participant.id}
                    className="min-w-[240px] rounded-[18px] border border-white/8 bg-[#121722] p-3"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/openstream-participant", participant.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                  >
                    <div className="aspect-video rounded-[12px] border border-white/8 bg-[linear-gradient(180deg,#222833_0%,#11151b_100%)]" />
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{participant.displayName}</p>
                        <p className="mt-1 text-xs text-white/50">{formatStudioEnum(participant.role)} · {participant.isReady ? "Ready" : "Needs prep"}</p>
                      </div>
                      <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${participantStateBadgeClass(participant.state)}`}>
                        {formatStudioEnum(participant.state)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
              <div className="flex flex-wrap gap-2">
                <PanelTab active={activePanel === "guests"} count={snapshot.stats.participantCount} label="Guests" onClick={() => setActivePanel("guests")} />
                <PanelTab active={activePanel === "invites"} count={activeInvites.length} label="Invites" onClick={() => setActivePanel("invites")} />
                <PanelTab active={activePanel === "style"} label="Style" onClick={() => setActivePanel("style")} />
              </div>
              {activePanel === "style" && selectedSlot ? (
                <div className="mt-4 rounded-[18px] border border-white/8 bg-[#121722] p-4">
                  <p className="text-base font-semibold text-white">{formatSlotLabel(selectedSlot.id)}</p>
                  <p className="mt-1 text-sm text-white/55">
                    {selectedParticipant ? `${selectedParticipant.displayName} - ${formatStudioEnum(selectedParticipant.state)}` : "Select a slot and assign a source."}
                  </p>
                </div>
              ) : activePanel === "guests" ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <RailMetric label="Greenroom" value={greenroom.length} />
                  <RailMetric label="Backstage" value={backstage.length} />
                  <RailMetric label="On stage" value={onStage.length} />
                </div>
              ) : activePanel === "invites" ? (
                <p className="mt-4 text-sm text-white/55">Create role-based guest access without leaving the stage route.</p>
              ) : null}
            </div>

            {activePanel === "guests" ? (
            <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Greenroom</p>
                <Link href={`/app/studios/${studioId}`} className="text-xs text-white/55 underline underline-offset-4">Control room</Link>
              </div>
              <div className="space-y-3">
                {greenroom.length ? (
                  greenroom.slice(0, 4).map((participant) => (
                    <div key={participant.id} className="flex items-center justify-between gap-3 rounded-[16px] border border-white/8 bg-[#121722] p-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{participant.displayName}</p>
                        <p className="mt-1 text-xs text-white/50">{participant.isReady ? "Ready to admit" : "Waiting in greenroom"}</p>
                      </div>
                      <Button className="bg-white/8 px-3 text-white hover:bg-white/12" tone="ghost" onClick={() => void moveParticipant(participant, "BACKSTAGE")}>
                        Admit backstage
                      </Button>
                    </div>
                  ))
                ) : (
                  <div className="rounded-[16px] border border-dashed border-white/10 bg-[#121722] p-3 text-sm text-white/50">No guests waiting.</div>
                )}
              </div>

                <div className="mt-5">
                  <p className="mb-3 text-[11px] uppercase tracking-[0.3em] text-white/42">Source library</p>
                  <div className="mb-3 rounded-[16px] border border-white/8 bg-[#121722] px-3 py-2 text-xs text-white/58">
                    {selectedSlot ? `${selectedSlotLabel} is armed. Add or drag a source to replace that shot.` : "Pick a shot on the stage, then add or drag a source."}
                  </div>
                  <div className="space-y-3">
                  {liveSources.length ? (
                    liveSources.map((participant) => (
                      <div
                        key={participant.id}
                        className="rounded-[16px] border border-white/8 bg-[#121722] p-3"
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/openstream-participant", participant.id);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-white">{participant.displayName}</p>
                            <p className="mt-1 text-xs text-white/50">{formatStudioEnum(participant.role)}</p>
                          </div>
                          <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${participantStateBadgeClass(participant.state)}`}>
                            {formatStudioEnum(participant.state)}
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button className="bg-white/8 px-3 text-white hover:bg-white/12" tone="ghost" onClick={() => void assignParticipantToShot(participant)}>
                            Add to {selectedSlotLabel}
                          </Button>
                          {participant.state === "ON_STAGE" ? (
                            <Button className="bg-white/8 px-3 text-white hover:bg-white/12" tone="ghost" onClick={() => void moveParticipant(participant, "BACKSTAGE")}>
                              Backstage
                            </Button>
                          ) : (
                            <Button className="bg-white/8 px-3 text-white hover:bg-white/12" tone="ghost" onClick={() => void moveParticipant(participant, "ON_STAGE")}>
                              Bring on
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-[16px] border border-dashed border-white/10 bg-[#121722] p-3 text-sm text-white/50">No backstage or on-stage sources yet.</div>
                  )}
                </div>
              </div>
            </div>
            ) : null}

            {activePanel === "invites" ? (
              <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Guest access</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">Create secure studio links</h3>
                </div>

                <form className="mt-5 space-y-4" onSubmit={createInvite}>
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
                  <div className="mt-5 rounded-[18px] border border-white/8 bg-[#121722] p-4">
                    <p className="text-[11px] uppercase tracking-[0.25em] text-white/42">Latest invite</p>
                    <a className="mt-3 block break-all text-sm font-medium text-[#8fb0ff] underline" href={latestInviteUrl} rel="noreferrer" target="_blank">
                      {latestInviteUrl}
                    </a>
                  </div>
                ) : null}

                <div className="mt-5 space-y-3">
                  {snapshot.invites.length ? (
                    snapshot.invites.map((invite) => (
                      <div key={invite.id} className="rounded-[18px] border border-white/8 bg-[#121722] p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-sm font-semibold text-white">{invite.label ?? invite.email ?? "Link-only invite"}</p>
                            <p className="mt-1 text-xs text-white/50">
                              {formatStudioEnum(invite.role)} - expires {new Date(invite.expiresAt).toLocaleString()}
                            </p>
                          </div>
                          <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${invite.isActive ? "border border-emerald-500/30 bg-emerald-500/14 text-emerald-100" : "border border-white/10 bg-white/6 text-white/60"}`}>
                            {invite.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-[16px] border border-dashed border-white/10 bg-[#121722] p-3 text-sm text-white/50">No invite links created yet.</div>
                  )}
                </div>
              </div>
            ) : null}

            {activePanel === "style" ? (
              <div className="rounded-[28px] border border-white/8 bg-[#0f131a] p-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.35em] text-white/42">Style controls</p>
                  <h3 className="mt-2 text-xl font-semibold text-white">Tune the active shot</h3>
                  <p className="mt-2 text-sm text-white/55">Scene appearance stays tied to the selected layout and slot.</p>
                </div>

                <div className="mt-5 grid gap-4">
                  <Select className="border-white/10 bg-[#151922] text-white" label="Background" value={draft.background} onChange={(event) => void saveScene({ ...draft, background: event.target.value as StudioStageSceneConfig["background"] })}>
                    {Object.entries(studioStageBackgroundLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                  <Select
                    className="border-white/10 bg-[#151922] text-white"
                    label="Frame shape"
                    value={selectedSlot?.shape ?? "rounded"}
                    onChange={(event) =>
                      selectedSlot ? void saveScene(updateSlotShape(draft, selectedSlot.id, event.target.value as StudioStageSlot["shape"])) : undefined
                    }
                  >
                    {studioStageSlotShapes.map((shape) => (
                      <option key={shape} value={shape}>
                        {shape}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <ProductionStatCard detail="Guest names appear directly on the stage when labels are enabled." label="Labels" value={draft.showLabels ? "Visible" : "Hidden"} />
                  <ProductionStatCard detail="The selected slot updates immediately when you change its frame shape." label="Selected shot" value={selectedSlot ? formatSlotLabel(selectedSlot.id) : "None"} />
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button className="bg-white/8 text-white hover:bg-white/12" tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide labels" : "Show labels"}
                  </Button>
                  <Button className="bg-white/8 text-white hover:bg-white/12" disabled={!selectedSlot} tone="ghost" onClick={() => (selectedSlot ? void saveScene(clearSlot(draft, selectedSlot.id)) : undefined)}>
                    Clear slot
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function StageSlotPreview({
  feed,
  participant,
  showLabel,
  slotLabel
}: {
  feed: StagePublishedFeed | null;
  participant: Participant | null;
  showLabel: boolean;
  slotLabel: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoTrack = feed?.videoTrack ?? null;
  const previewStream = feed?.previewStream ?? null;

  useEffect(() => {
    const element = videoRef.current;
    if (!element) {
      return;
    }

    if (videoTrack) {
      videoTrack.attach(element);
      void element.play().catch(() => undefined);

      return () => {
        videoTrack.detach(element);
      };
    }

    if (!previewStream) {
      element.srcObject = null;
      return;
    }

    element.srcObject = previewStream;
    void element.play().catch(() => undefined);

    return () => {
      if (element.srcObject === previewStream) {
        element.srcObject = null;
      }
    };
  }, [previewStream, videoTrack]);

  return (
    <div className="relative h-full w-full bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(0,0,0,0.14))] text-left">
      {videoTrack || previewStream ? (
        <video ref={videoRef} autoPlay className="h-full w-full object-cover" muted playsInline />
      ) : (
        <div className="flex h-full items-center justify-center px-4 text-center text-sm text-white/68">
          {participant ? "Camera feed is connected from the dock when available." : "Drag a backstage or live source here."}
        </div>
      )}

      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.22)_0%,rgba(0,0,0,0)_42%,rgba(0,0,0,0.55)_100%)]" />
      <div className="absolute left-3 top-3 rounded-full bg-black/45 px-2 py-1 text-[10px] uppercase tracking-[0.25em] text-white/72">{slotLabel}</div>

      <div className="absolute inset-x-0 bottom-0 p-3">
        <p className="text-lg font-semibold text-white">{participant?.displayName ?? "Drop source"}</p>
        <p className="mt-1 text-xs text-white/72">
          {participant ? `${formatStudioEnum(participant.role)} - ${formatStudioEnum(participant.state)}` : "Assign a backstage or live source to this shot."}
        </p>
        {participant && showLabel ? (
          <span className="mt-3 inline-flex rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white">{participant.displayName}</span>
        ) : null}
      </div>
    </div>
  );
}

function StageCount({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-full border border-white/10 bg-white/6 px-3 py-2 text-xs text-white/72">
      <span className="uppercase tracking-[0.22em] text-white/42">{label}</span>
      <span className="ml-2 font-semibold text-white">{value}</span>
    </div>
  );
}

function PanelTab({
  active,
  count,
  label,
  onClick
}: {
  active: boolean;
  count?: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm transition ${
        active ? "bg-[#3569ff] text-white" : "bg-white/6 text-white/70 hover:bg-white/10"
      }`}
      onClick={onClick}
      type="button"
    >
      <span>{label}</span>
      {typeof count === "number" ? <span className={`rounded-full px-2 py-0.5 text-[11px] ${active ? "bg-white/18" : "bg-white/10"}`}>{count}</span> : null}
    </button>
  );
}

function ProductionStatCard({
  detail,
  label,
  value
}: {
  detail: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-[18px] border border-white/8 bg-[#121722] p-4">
      <p className="text-[11px] uppercase tracking-[0.25em] text-white/42">{label}</p>
      <p className="mt-2 text-base font-semibold text-white">{value}</p>
      <p className="mt-2 text-xs leading-5 text-white/50">{detail}</p>
    </div>
  );
}

function RailMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[18px] border border-white/8 bg-[#121722] p-4">
      <p className="text-[11px] uppercase tracking-[0.25em] text-white/42">{label}</p>
      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
    </div>
  );
}
