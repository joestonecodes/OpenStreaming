import { API_URL } from "./api";

export type StudioSummary = {
  id: string;
  name: string;
  description: string | null;
  status: "DRAFT" | "REHEARSAL" | "LIVE" | "ENDED";
  isReusable: boolean;
  activeSceneId: string | null;
  createdAt: string;
  updatedAt: string;
  sceneCount: number;
  participantCount: number;
  onStageCount: number;
};

export type StudioSnapshot = {
  studio: {
    id: string;
    workspaceId: string;
    workspaceName: string;
    name: string;
    description: string | null;
    status: "DRAFT" | "REHEARSAL" | "LIVE" | "ENDED";
    isReusable: boolean;
    activeSceneId: string | null;
    settings: Record<string, unknown>;
    createdAt: string;
    updatedAt: string;
  };
  scenes: Array<{
    id: string;
    name: string;
    layout: "SINGLE" | "INTERVIEW" | "GRID" | "SCREEN_SHARE" | "PIP" | "MEDIA";
    position: number;
    config: Record<string, unknown>;
    isActive: boolean;
  }>;
  invites: Array<{
    id: string;
    role: "HOST" | "PRODUCER" | "GUEST";
    email: string | null;
    label: string | null;
    expiresAt: string;
    revokedAt: string | null;
    isActive: boolean;
  }>;
  participants: Array<{
    id: string;
    displayName: string;
    participantType: "MEMBER" | "GUEST";
    role: "HOST" | "PRODUCER" | "GUEST";
    state: "GREENROOM" | "BACKSTAGE" | "ON_STAGE" | "REMOVED" | "LEFT";
    isReady: boolean;
    notes: string | null;
    joinedAt: string;
    lastSeenAt: string | null;
    leftAt: string | null;
    user: {
      id: string;
      name: string;
      email: string;
    } | null;
    invite: {
      id: string;
      label: string | null;
      email: string | null;
      role: "HOST" | "PRODUCER" | "GUEST";
      expiresAt: string;
      revokedAt: string | null;
    } | null;
  }>;
  currentRun: {
    id: string;
    status: "REHEARSAL" | "LIVE" | "ENDED";
    startedAt: string;
    endedAt: string | null;
    event: {
      id: string;
      title: string;
      status: "DRAFT" | "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED";
      scheduledFor: string | null;
    } | null;
    outputs: Array<{
      id: string;
      destinationId: string;
      eventDestinationId: string | null;
      position: number;
      name: string;
      provider: "CUSTOM_RTMP";
      state: "READY" | "STANDBY" | "LIVE" | "ENDED" | "FAILED";
      healthNote: string | null;
      lastError: string | null;
      retryCount: number;
    }>;
    timeline: Array<{
      id: string;
      eventType: string;
      message: string;
      occurredAt: string;
      actor: {
        id: string;
        name: string;
        email: string;
      } | null;
      scene: {
        id: string;
        name: string;
      } | null;
      participant: {
        id: string;
        displayName: string;
        role: "HOST" | "PRODUCER" | "GUEST";
        state: "GREENROOM" | "BACKSTAGE" | "ON_STAGE" | "REMOVED" | "LEFT";
      } | null;
      metadata: Record<string, unknown>;
    }>;
  } | null;
  stats: {
    greenroomCount: number;
    backstageCount: number;
    onStageCount: number;
    removedCount: number;
    participantCount: number;
  };
};

export function studioSocketUrl(studioId: string, options?: { guestToken?: string; participantId?: string }) {
  const base = API_URL.replace(/^http/, "ws");
  const url = new URL(`/ws/studios/${studioId}`, `${base}/`);

  if (options?.guestToken && options.participantId) {
    url.searchParams.set("guestToken", options.guestToken);
    url.searchParams.set("participantId", options.participantId);
  }

  return url.toString();
}

export function studioStatusTone(status: StudioSummary["status"] | StudioSnapshot["studio"]["status"]) {
  if (status === "LIVE") {
    return "bg-red-100 text-red-700";
  }

  if (status === "REHEARSAL") {
    return "bg-amber-100 text-amber-700";
  }

  if (status === "ENDED") {
    return "bg-slate-200 text-slate-700";
  }

  return "bg-haze text-frame";
}

export function participantStateTone(state: StudioSnapshot["participants"][number]["state"]) {
  if (state === "ON_STAGE") {
    return "bg-emerald-100 text-emerald-700";
  }

  if (state === "BACKSTAGE") {
    return "bg-sky-100 text-sky-700";
  }

  if (state === "REMOVED") {
    return "bg-rose-100 text-rose-700";
  }

  if (state === "LEFT") {
    return "bg-slate-200 text-slate-700";
  }

  return "bg-violet-100 text-violet-700";
}

export function formatStudioEnum(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
