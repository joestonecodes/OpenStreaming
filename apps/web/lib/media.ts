import type { StudioSnapshot } from "./studio";

export type StudioMediaSessionResponse = {
  participant: {
    id: string;
    displayName: string;
    role: "HOST" | "PRODUCER" | "GUEST";
    state: "GREENROOM" | "BACKSTAGE" | "ON_STAGE" | "REMOVED" | "LEFT";
  };
  snapshot: StudioSnapshot;
  mediaSession: {
    serverUrl: string;
    roomName: string;
    token: string;
    identity: string;
  };
};

export type MediaPreferences = {
  audioInputId?: string;
  videoInputId?: string;
};

export function parseMediaPreferences(value: unknown): MediaPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const candidate = value as Record<string, unknown>;
  if (candidate.studioMedia && typeof candidate.studioMedia === "object" && !Array.isArray(candidate.studioMedia)) {
    return parseMediaPreferences(candidate.studioMedia);
  }

  return {
    audioInputId: typeof candidate.audioInputId === "string" ? candidate.audioInputId : undefined,
    videoInputId: typeof candidate.videoInputId === "string" ? candidate.videoInputId : undefined
  };
}

export function mergeMediaPreferences(
  preferences: Record<string, unknown> | undefined,
  mediaPreferences: MediaPreferences
) {
  return {
    ...(preferences ?? {}),
    studioMedia: mediaPreferences
  };
}

export function readGuestMediaPreferences(participantId: string) {
  if (typeof window === "undefined" || !participantId) {
    return {};
  }

  try {
    const raw = window.sessionStorage.getItem(`openstream.guest-media.${participantId}`);
    return raw ? parseMediaPreferences(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function writeGuestMediaPreferences(participantId: string, preferences: MediaPreferences) {
  if (typeof window === "undefined" || !participantId) {
    return;
  }

  window.sessionStorage.setItem(`openstream.guest-media.${participantId}`, JSON.stringify(preferences));
}
