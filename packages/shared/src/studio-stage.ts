import type { StudioLayoutValue } from "./studio.js";

export const studioStageBackgrounds = ["carbon", "linen", "signal", "midnight"] as const;
export type StudioStageBackgroundValue = (typeof studioStageBackgrounds)[number];

export const studioStageSlotShapes = ["rounded", "square", "circle"] as const;
export type StudioStageSlotShapeValue = (typeof studioStageSlotShapes)[number];

export type StudioStageSlot = {
  h: number;
  id: string;
  participantId: string | null;
  shape: StudioStageSlotShapeValue;
  w: number;
  x: number;
  y: number;
  z: number;
};

export type StudioStageSceneConfig = {
  background: StudioStageBackgroundValue;
  showLabels: boolean;
  slots: StudioStageSlot[];
  version: 1;
};

export const studioStageBackgroundLabels: Record<StudioStageBackgroundValue, string> = {
  carbon: "Carbon",
  linen: "Linen",
  midnight: "Midnight",
  signal: "Signal"
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBackground(value: unknown): value is StudioStageBackgroundValue {
  return typeof value === "string" && studioStageBackgrounds.includes(value as StudioStageBackgroundValue);
}

function isShape(value: unknown): value is StudioStageSlotShapeValue {
  return typeof value === "string" && studioStageSlotShapes.includes(value as StudioStageSlotShapeValue);
}

function normalizeSlot(defaultSlot: StudioStageSlot, value: unknown): StudioStageSlot {
  if (!isObject(value)) {
    return defaultSlot;
  }

  return {
    h: typeof value.h === "number" ? clamp(value.h, 10, 100) : defaultSlot.h,
    id: typeof value.id === "string" && value.id ? value.id : defaultSlot.id,
    participantId: typeof value.participantId === "string" && value.participantId ? value.participantId : null,
    shape: isShape(value.shape) ? value.shape : defaultSlot.shape,
    w: typeof value.w === "number" ? clamp(value.w, 10, 100) : defaultSlot.w,
    x: typeof value.x === "number" ? clamp(value.x, 0, 100) : defaultSlot.x,
    y: typeof value.y === "number" ? clamp(value.y, 0, 100) : defaultSlot.y,
    z: typeof value.z === "number" ? clamp(value.z, 1, 20) : defaultSlot.z
  };
}

export function createDefaultStudioStageSlots(layout: StudioLayoutValue): StudioStageSlot[] {
  switch (layout) {
    case "SINGLE":
      return [{ h: 84, id: "slot-1", participantId: null, shape: "rounded", w: 88, x: 6, y: 8, z: 1 }];
    case "INTERVIEW":
      return [
        { h: 72, id: "slot-1", participantId: null, shape: "rounded", w: 40, x: 8, y: 14, z: 1 },
        { h: 72, id: "slot-2", participantId: null, shape: "rounded", w: 40, x: 52, y: 14, z: 2 }
      ];
    case "GRID":
      return [
        { h: 27, id: "slot-1", participantId: null, shape: "rounded", w: 28, x: 4, y: 8, z: 1 },
        { h: 27, id: "slot-2", participantId: null, shape: "rounded", w: 28, x: 36, y: 8, z: 2 },
        { h: 27, id: "slot-3", participantId: null, shape: "rounded", w: 28, x: 68, y: 8, z: 3 },
        { h: 27, id: "slot-4", participantId: null, shape: "rounded", w: 28, x: 4, y: 38, z: 4 },
        { h: 27, id: "slot-5", participantId: null, shape: "rounded", w: 28, x: 36, y: 38, z: 5 },
        { h: 27, id: "slot-6", participantId: null, shape: "rounded", w: 28, x: 68, y: 38, z: 6 },
        { h: 20, id: "slot-7", participantId: null, shape: "rounded", w: 20, x: 8, y: 68, z: 7 },
        { h: 20, id: "slot-8", participantId: null, shape: "rounded", w: 20, x: 30, y: 68, z: 8 },
        { h: 20, id: "slot-9", participantId: null, shape: "rounded", w: 20, x: 52, y: 68, z: 9 },
        { h: 20, id: "slot-10", participantId: null, shape: "rounded", w: 20, x: 74, y: 68, z: 10 }
      ];
    case "SCREEN_SHARE":
      return [
        { h: 78, id: "slot-1", participantId: null, shape: "square", w: 72, x: 4, y: 10, z: 1 },
        { h: 26, id: "slot-2", participantId: null, shape: "rounded", w: 22, x: 74, y: 62, z: 2 }
      ];
    case "PIP":
      return [
        { h: 84, id: "slot-1", participantId: null, shape: "rounded", w: 88, x: 6, y: 8, z: 1 },
        { h: 24, id: "slot-2", participantId: null, shape: "rounded", w: 20, x: 72, y: 12, z: 2 }
      ];
    case "MEDIA":
      return [{ h: 88, id: "slot-1", participantId: null, shape: "square", w: 92, x: 4, y: 6, z: 1 }];
    default:
      return [{ h: 84, id: "slot-1", participantId: null, shape: "rounded", w: 88, x: 6, y: 8, z: 1 }];
  }
}

export function normalizeStudioStageSceneConfig(layout: StudioLayoutValue, value: unknown): StudioStageSceneConfig {
  const defaults = createDefaultStudioStageSlots(layout);
  const input = isObject(value) ? value : {};
  const inputSlots = Array.isArray(input.slots) ? input.slots : [];

  const slots = defaults.map((defaultSlot, index) => normalizeSlot(defaultSlot, inputSlots[index]));

  return {
    background: isBackground(input.background) ? input.background : "carbon",
    showLabels: typeof input.showLabels === "boolean" ? input.showLabels : true,
    slots,
    version: 1
  };
}

export function assignParticipantsToStageSlots(config: StudioStageSceneConfig, participantIds: string[]) {
  const nextIds = Array.from(new Set(participantIds.filter(Boolean)));

  return {
    ...config,
    slots: config.slots.map((slot, index) => ({
      ...slot,
      participantId: nextIds[index] ?? null
    }))
  } satisfies StudioStageSceneConfig;
}
