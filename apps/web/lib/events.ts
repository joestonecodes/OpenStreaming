export type BroadcastEventSummary = {
  id: string;
  workspaceId: string;
  studioId: string | null;
  studioName: string | null;
  duplicatedFromId: string | null;
  seriesId: string | null;
  title: string;
  slug: string;
  description: string | null;
  status: "DRAFT" | "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED";
  mode: "LIVE_STUDIO" | "PRE_RECORDED";
  privacy: "PUBLIC" | "UNLISTED" | "PRIVATE";
  scheduledFor: string | null;
  expectedDurationMin: number | null;
  tags: string[];
  metadata: {
    countdownSeconds?: number | null;
    trimStartSeconds?: number | null;
    trimEndSeconds?: number | null;
    registrationRequired?: boolean;
    notes?: string | null;
    recurrence?: {
      frequency?: string;
      occurrences?: number;
    };
  };
  createdAt: string;
  updatedAt: string;
  destinationCount: number;
  destinations: Array<{
    id: string;
    position: number;
    metadata: Record<string, unknown>;
    destination: {
      id: string;
      name: string;
      provider: string;
      rtmpUrl: string;
    };
  }>;
  assets: {
    thumbnail: EventAsset | null;
    prerecorded: EventAsset | null;
    countdown: EventAsset | null;
  };
};

export type EventAsset = {
  id: string;
  name: string;
  kind: string;
  contentType: string;
  status: string;
};

export type BroadcastEventDetailResponse = {
  event: BroadcastEventSummary;
  seriesEvents: BroadcastEventSummary[];
};

export function broadcastEventStatusTone(status: BroadcastEventSummary["status"]) {
  if (status === "LIVE") {
    return "bg-red-100 text-red-700";
  }

  if (status === "SCHEDULED") {
    return "bg-amber-100 text-amber-700";
  }

  if (status === "COMPLETED") {
    return "bg-emerald-100 text-emerald-700";
  }

  if (status === "CANCELLED") {
    return "bg-slate-200 text-slate-700";
  }

  return "bg-blue-100 text-blue-700";
}

export function broadcastEventModeTone(mode: BroadcastEventSummary["mode"]) {
  return mode === "PRE_RECORDED" ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700";
}

export function formatEventEnum(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}

export function toLocalDateTimeInput(value: string | null | undefined) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  const offsetMs = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function fromLocalDateTimeInput(value: string) {
  return value ? new Date(value).toISOString() : null;
}
