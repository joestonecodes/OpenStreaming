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
    return "bg-[linear-gradient(135deg,#f3eee7_0%,#d8cfc2_48%,#a59682_100%)]";
  }

  if (background === "signal") {
    return "bg-[radial-gradient(circle_at_top_left,_rgba(255,255,255,0.18),transparent_28%),linear-gradient(135deg,#8a2d20_0%,#c84d26_44%,#ef9d4e_100%)]";
  }

  if (background === "midnight") {
    return "bg-[radial-gradient(circle_at_top,_rgba(138,181,226,0.28),transparent_28%),linear-gradient(135deg,#32405a_0%,#40557a_44%,#6f93c7_100%)]";
  }

  return "bg-[radial-gradient(circle_at_top,_rgba(255,255,255,0.14),transparent_24%),linear-gradient(135deg,#433a33_0%,#6b5e53_46%,#b8a792_100%)]";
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
    return "border border-[rgba(199,63,50,0.16)] bg-[rgba(199,63,50,0.08)] text-[#9f3429]";
  }

  if (status === "REHEARSAL") {
    return "border border-[rgba(221,91,0,0.16)] bg-[rgba(221,91,0,0.08)] text-[#a64a08]";
  }

  if (status === "ENDED") {
    return "border border-[var(--line)] bg-[var(--surface-muted)] text-[var(--muted)]";
  }

  return "border border-[rgba(0,117,222,0.16)] bg-[var(--accent-tint)] text-[var(--accent-soft)]";
}

function participantStateBadgeClass(state: Participant["state"]) {
  if (state === "ON_STAGE") {
    return "border border-[rgba(26,174,57,0.16)] bg-[rgba(26,174,57,0.08)] text-[#12792a]";
  }

  if (state === "BACKSTAGE") {
    return "border border-[rgba(0,117,222,0.16)] bg-[var(--accent-tint)] text-[var(--accent-soft)]";
  }

  if (state === "GREENROOM") {
    return "border border-[rgba(57,28,87,0.16)] bg-[rgba(57,28,87,0.08)] text-[#5a3a7f]";
  }

  if (state === "REMOVED") {
    return "border border-[rgba(199,63,50,0.16)] bg-[rgba(199,63,50,0.08)] text-[#9f3429]";
  }

  return "border border-[var(--line)] bg-[var(--surface-muted)] text-[var(--muted)]";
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
    return <div className="studio-page p-6 text-sm text-[var(--muted)]">Loading stage...</div>;
  }

  if (!snapshot || !activeScene || !draft) {
    return <div className="studio-page p-6 text-sm text-[var(--danger)]">{error ?? "Stage unavailable."}</div>;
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
  const panel = "paper-panel";
  const mutedPanel = "paper-panel-muted";

  return (
    <div className="studio-page">
      <div className="border-b paper-divider bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-4 py-4 lg:px-6">
          <div>
            <p className="paper-kicker">OpenStream Studio</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="paper-title text-[32px] leading-none tracking-[-0.625px]">{snapshot.studio.name}</h1>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${studioStatusBadgeClass(snapshot.studio.status)}`}>
                {formatStudioEnum(snapshot.studio.status)}
              </span>
            </div>
            <p className="paper-body mt-2 text-sm">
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
              <Button tone="ghost">
                Control room
              </Button>
            </Link>
            <Link href={`/app/studios/${studioId}/preflight`}>
              <Button tone="ghost">
                Devices
              </Button>
            </Link>
            <Button disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>
              Rehearsal
            </Button>
            <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>
              Go live
            </Button>
            <Button disabled={busy === "status:ENDED"} tone="secondary" onClick={() => void setStudioStatus("ENDED")}>
              End show
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1600px] px-4 py-4 lg:px-6">
        {error ? (
          <div className="mb-4 rounded-[12px] border border-[rgba(199,63,50,0.16)] bg-[rgba(199,63,50,0.08)] px-4 py-3 text-sm text-[#9f3429]">
            {error}
          </div>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_360px]">
          <div className={`${panel} p-3`}>
            <div className="mb-3 flex items-center justify-between gap-3 px-1">
              <div>
                <p className="paper-kicker">Scenes</p>
                <p className="paper-body mt-1 text-sm">{snapshot.scenes.length} ready to switch</p>
              </div>
              <Button disabled={busy === "scene:create"} tone="ghost" onClick={() => void handleCreateScene()}>
                {busy === "scene:create" ? "Adding..." : "+ Scene"}
              </Button>
            </div>
            <div className="space-y-2">
              {snapshot.scenes.map((scene) => (
                <button
                  key={scene.id}
                  className={`w-full rounded-[20px] border p-3 text-left transition ${
                    scene.id === activeScene.id
                      ? "border-[rgba(0,117,222,0.18)] bg-[var(--accent-tint)]"
                      : "border-[var(--line)] bg-[var(--surface-muted)] hover:border-[var(--line-strong)] hover:bg-[var(--surface)]"
                  }`}
                  onClick={() => void mutate(`/scenes/${scene.id}/activate`)}
                  type="button"
                >
                  <div className="paper-video aspect-video rounded-[14px]" />
                  <p className="paper-title mt-3 text-sm">{scene.name}</p>
                  <p className="paper-body mt-1 text-xs">{studioLayoutLabels[scene.layout]}</p>
                </button>
              ))}
            </div>
            <Button className="mt-3 w-full" disabled={busy === "scene:duplicate"} tone="ghost" onClick={() => void handleDuplicateScene()}>
              {busy === "scene:duplicate" ? "Duplicating..." : "Duplicate selected scene"}
            </Button>
          </div>

          <div className="space-y-4">
            <div className={`${panel} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="paper-kicker">Stage</p>
                  <h2 className="paper-title mt-2 text-[28px] leading-[1.05] tracking-[-0.625px]">{activeScene.name}</h2>
                  <p className="paper-body mt-2 text-sm">Preview in the center, layouts below, guests and invites on the rail.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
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
                  <Button tone="ghost" onClick={() => setActivePanel("invites")}>
                    Invite guest
                  </Button>
                </div>
              </div>

            <div className={`mt-4 relative aspect-video overflow-hidden rounded-[16px] border border-[rgba(0,0,0,0.08)] ${backgroundClasses(draft.background)}`}>
              <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-[linear-gradient(180deg,rgba(36,32,29,0.22),transparent)] px-4 py-4">
                <span className="rounded-full border border-white/40 bg-white/25 px-3 py-1 text-[11px] uppercase tracking-[0.3em] text-white">Program preview</span>
                <span className="rounded-full border border-white/35 bg-white/18 px-3 py-1 text-[11px] text-white">{studioLayoutLabels[activeScene.layout]}</span>
              </div>
              {draft.slots.map((slot) => {
                const participant = slot.participantId ? snapshot.participants.find((entry) => entry.id === slot.participantId) ?? null : null;
                const feed = participant ? publishedFeedMap.get(participant.id) ?? null : null;
                return (
                  <button
                    key={slot.id}
                    className={`absolute overflow-hidden border transition ${
                      selectedSlotId === slot.id
                        ? "border-white/80 bg-white/18 shadow-[0_0_0_1px_rgba(255,255,255,0.22)]"
                        : "border-white/35 bg-[rgba(255,255,255,0.12)] hover:border-white/60 hover:bg-[rgba(255,255,255,0.18)]"
                    } ${slot.shape === "circle" ? "rounded-full" : slot.shape === "square" ? "rounded-[8px]" : "rounded-[16px]"}`}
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
                    className={`rounded-full border px-3 py-2 text-sm font-medium transition ${
                      activeScene.layout === value
                        ? "border-[rgba(0,117,222,0.16)] bg-[var(--accent-tint)] text-[var(--accent-soft)]"
                        : "border-[var(--line)] bg-[var(--surface-muted)] text-[var(--muted)] hover:bg-[var(--surface)]"
                    }`}
                    onClick={() => void saveScene(remapLayout(draft, value as StudioLayoutValue), value as StudioLayoutValue)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className={`${mutedPanel} p-4`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="paper-kicker">Live controls</p>
                    <h3 className="paper-title mt-2 text-[22px] leading-[1.1]">Run the show from one strip</h3>
                    <p className="paper-body mt-2 text-sm">Use show state, labels, outputs, and invites without leaving the stage route.</p>
                  </div>
                  <div className="paper-pill uppercase tracking-[0.2em]">
                    {studioStatusSummary(snapshot.studio.status)}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button disabled={busy === "status:REHEARSAL"} tone="ghost" onClick={() => void setStudioStatus("REHEARSAL")}>
                    Rehearsal
                  </Button>
                  <Button disabled={busy === "status:LIVE"} onClick={() => void setStudioStatus("LIVE")}>
                    Go live
                  </Button>
                  <Button tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide name labels" : "Show name labels"}
                  </Button>
                  <Button tone="ghost" onClick={() => setActivePanel("invites")}>
                    Open invites
                  </Button>
                  <Link href="/app/destinations">
                    <Button tone="ghost">Outputs</Button>
                  </Link>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <ProductionStatCard detail="Scene activation currently cuts directly between layouts." label="Scene switching" value="Cut live" />
                  <ProductionStatCard detail="Ready guests can move straight from the rail to the stage." label="Guests ready" value={String(readyParticipants)} />
                  <ProductionStatCard detail="Destination connectors live on the shared outputs page." label="Outputs" value="Manage" />
                  <ProductionStatCard detail="Cloud recording is planned for a later media slice." label="Recording" value="Planned" />
                </div>
              </div>

              <div className={`${mutedPanel} p-4`}>
                <div>
                  <p className="paper-kicker">Control dock</p>
                  <p className="paper-body mt-1 text-sm">Primary live controls stay pinned beside the program preview.</p>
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

            <div className={`hidden ${mutedPanel} p-4`}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="paper-kicker">Sources</p>
                  <p className="paper-body mt-1 text-sm">Drag these onto the stage or use the controls to prepare each source.</p>
                </div>
                {selectedSlot ? <div className="paper-pill">Selected: {selectedSlot.id.replace("slot-", "Shot ")}</div> : null}
              </div>
              <div className="mb-3 grid gap-3 md:grid-cols-[180px_180px_auto]">
                <Select label="Background" value={draft.background} onChange={(event) => void saveScene({ ...draft, background: event.target.value as StudioStageSceneConfig["background"] })}>
                  {Object.entries(studioStageBackgroundLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                <Select label="Frame shape" value={selectedSlot?.shape ?? "rounded"} onChange={(event) => selectedSlot ? void saveScene(updateSlotShape(draft, selectedSlot.id, event.target.value as StudioStageSlot["shape"])) : undefined}>
                  {studioStageSlotShapes.map((shape) => <option key={shape} value={shape}>{shape}</option>)}
                </Select>
                <div className="flex items-end">
                  <Button tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide labels" : "Show labels"}
                  </Button>
                </div>
              </div>

              <div className="flex gap-3 overflow-x-auto pb-2">
                {[...onStage, ...backstage].map((participant) => (
                  <div
                    key={participant.id}
                    className={`${mutedPanel} min-w-[240px] p-3`}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/openstream-participant", participant.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                  >
                    <div className="paper-video aspect-video rounded-[12px]" />
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="paper-title text-sm">{participant.displayName}</p>
                        <p className="paper-body mt-1 text-xs">{formatStudioEnum(participant.role)} - {participant.isReady ? "Ready" : "Needs prep"}</p>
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
            <div className={`${panel} p-4`}>
              <div className="flex flex-wrap gap-2">
                <PanelTab active={activePanel === "guests"} count={snapshot.stats.participantCount} label="Guests" onClick={() => setActivePanel("guests")} />
                <PanelTab active={activePanel === "invites"} count={activeInvites.length} label="Invites" onClick={() => setActivePanel("invites")} />
                <PanelTab active={activePanel === "style"} label="Style" onClick={() => setActivePanel("style")} />
              </div>
              {activePanel === "style" && selectedSlot ? (
                <div className={`${mutedPanel} mt-4 p-4`}>
                  <p className="paper-title text-base">{formatSlotLabel(selectedSlot.id)}</p>
                  <p className="paper-body mt-1 text-sm">
                    {selectedParticipant ? `${selectedParticipant.displayName} · ${formatStudioEnum(selectedParticipant.state)}` : "Select a slot and assign a source."}
                  </p>
                </div>
              ) : activePanel === "guests" ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <RailMetric label="Greenroom" value={greenroom.length} />
                  <RailMetric label="Backstage" value={backstage.length} />
                  <RailMetric label="On stage" value={onStage.length} />
                </div>
              ) : activePanel === "invites" ? (
                <p className="paper-body mt-4 text-sm">Create role-based guest access without leaving the stage route.</p>
              ) : null}
            </div>

            {activePanel === "guests" ? (
            <div className={`${panel} p-4`}>
              <div className="mb-4 flex items-center justify-between">
                <p className="paper-kicker">Greenroom</p>
                <Link href={`/app/studios/${studioId}`} className="text-xs text-[var(--muted)] underline underline-offset-4">Control room</Link>
              </div>
              <div className="space-y-3">
                {greenroom.length ? (
                  greenroom.slice(0, 4).map((participant) => (
                    <div key={participant.id} className={`${mutedPanel} flex items-center justify-between gap-3 p-3`}>
                      <div>
                        <p className="paper-title text-sm">{participant.displayName}</p>
                        <p className="paper-body mt-1 text-xs">{participant.isReady ? "Ready to admit" : "Waiting in greenroom"}</p>
                      </div>
                      <Button tone="ghost" onClick={() => void moveParticipant(participant, "BACKSTAGE")}>
                        Admit backstage
                      </Button>
                    </div>
                  ))
                ) : (
                  <div className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-muted)] p-3 text-sm text-[var(--muted)]">No guests waiting.</div>
                )}
              </div>

                <div className="mt-5">
                  <p className="paper-kicker mb-3">Source library</p>
                  <div className={`${mutedPanel} mb-3 px-3 py-2 text-xs text-[var(--muted)]`}>
                    {selectedSlot ? `${selectedSlotLabel} is armed. Add or drag a source to replace that shot.` : "Pick a shot on the stage, then add or drag a source."}
                  </div>
                  <div className="space-y-3">
                  {liveSources.length ? (
                    liveSources.map((participant) => (
                      <div
                        key={participant.id}
                        className={`${mutedPanel} p-3`}
                        draggable
                        onDragStart={(event) => {
                          event.dataTransfer.setData("text/openstream-participant", participant.id);
                          event.dataTransfer.effectAllowed = "move";
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="paper-title truncate text-sm">{participant.displayName}</p>
                            <p className="paper-body mt-1 text-xs">{formatStudioEnum(participant.role)}</p>
                          </div>
                          <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${participantStateBadgeClass(participant.state)}`}>
                            {formatStudioEnum(participant.state)}
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button tone="ghost" onClick={() => void assignParticipantToShot(participant)}>
                            Add to {selectedSlotLabel}
                          </Button>
                          {participant.state === "ON_STAGE" ? (
                            <Button tone="ghost" onClick={() => void moveParticipant(participant, "BACKSTAGE")}>
                              Backstage
                            </Button>
                          ) : (
                            <Button tone="ghost" onClick={() => void moveParticipant(participant, "ON_STAGE")}>
                              Bring on
                            </Button>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-muted)] p-3 text-sm text-[var(--muted)]">No backstage or on-stage sources yet.</div>
                  )}
                </div>
              </div>
            </div>
            ) : null}

            {activePanel === "invites" ? (
              <div className={`${panel} p-4`}>
                <div>
                  <p className="paper-kicker">Guest access</p>
                  <h3 className="paper-title mt-2 text-[22px] leading-[1.1]">Create secure studio links</h3>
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
                  <div className={`${mutedPanel} mt-5 p-4`}>
                    <p className="paper-kicker">Latest invite</p>
                    <a className="mt-3 block break-all text-sm font-medium text-[var(--accent)] underline" href={latestInviteUrl} rel="noreferrer" target="_blank">
                      {latestInviteUrl}
                    </a>
                  </div>
                ) : null}

                <div className="mt-5 space-y-3">
                  {snapshot.invites.length ? (
                    snapshot.invites.map((invite) => (
                      <div key={invite.id} className={`${mutedPanel} p-4`}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="paper-title text-sm">{invite.label ?? invite.email ?? "Link-only invite"}</p>
                            <p className="paper-body mt-1 text-xs">
                              {formatStudioEnum(invite.role)} · expires {new Date(invite.expiresAt).toLocaleString()}
                            </p>
                          </div>
                          <span className={`inline-flex rounded-full px-2 py-1 text-[11px] font-medium ${invite.isActive ? "border border-[rgba(26,174,57,0.16)] bg-[rgba(26,174,57,0.08)] text-[#12792a]" : "border border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]"}`}>
                            {invite.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-muted)] p-3 text-sm text-[var(--muted)]">No invite links created yet.</div>
                  )}
                </div>
              </div>
            ) : null}

            {activePanel === "style" ? (
              <div className={`${panel} p-4`}>
                <div>
                  <p className="paper-kicker">Style controls</p>
                  <h3 className="paper-title mt-2 text-[22px] leading-[1.1]">Tune the active shot</h3>
                  <p className="paper-body mt-2 text-sm">Scene appearance stays tied to the selected layout and slot.</p>
                </div>

                <div className="mt-5 grid gap-4">
                  <Select label="Background" value={draft.background} onChange={(event) => void saveScene({ ...draft, background: event.target.value as StudioStageSceneConfig["background"] })}>
                    {Object.entries(studioStageBackgroundLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                  <Select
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
                  <Button tone="ghost" onClick={() => void saveScene({ ...draft, showLabels: !draft.showLabels })}>
                    {draft.showLabels ? "Hide labels" : "Show labels"}
                  </Button>
                  <Button disabled={!selectedSlot} tone="ghost" onClick={() => (selectedSlot ? void saveScene(clearSlot(draft, selectedSlot.id)) : undefined)}>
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
    <div className="rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--muted)]">
      <span className="uppercase tracking-[0.22em] text-[var(--muted-soft)]">{label}</span>
      <span className="ml-2 font-semibold text-[var(--text)]">{value}</span>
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
      className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
        active
          ? "border-[rgba(0,117,222,0.16)] bg-[var(--accent-tint)] text-[var(--accent-soft)]"
          : "border-[var(--line)] bg-[var(--surface-muted)] text-[var(--muted)] hover:bg-[var(--surface)]"
      }`}
      onClick={onClick}
      type="button"
    >
      <span>{label}</span>
      {typeof count === "number" ? (
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] ${
            active ? "bg-[rgba(0,117,222,0.08)] text-[var(--accent-soft)]" : "bg-[var(--surface)] text-[var(--muted)]"
          }`}
        >
          {count}
        </span>
      ) : null}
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
    <div className="paper-panel-muted p-4">
      <p className="paper-kicker">{label}</p>
      <p className="paper-title mt-2 text-base">{value}</p>
      <p className="paper-body mt-2 text-xs leading-5">{detail}</p>
    </div>
  );
}

function RailMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="paper-panel-muted p-4">
      <p className="paper-kicker">{label}</p>
      <p className="paper-title mt-2 text-xl">{value}</p>
    </div>
  );
}
