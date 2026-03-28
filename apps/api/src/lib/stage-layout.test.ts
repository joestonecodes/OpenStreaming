import { assignParticipantsToStageSlots, createDefaultStudioStageSlots, normalizeStudioStageSceneConfig } from "@openstream/shared";
import { describe, expect, it } from "vitest";

describe("normalizeStudioStageSceneConfig", () => {
  it("builds a valid default config from legacy scene metadata", () => {
    const normalized = normalizeStudioStageSceneConfig("INTERVIEW", {
      background: "linen"
    });

    expect(normalized).toMatchObject({
      background: "linen",
      showLabels: true,
      version: 1
    });
    expect(normalized.slots).toHaveLength(2);
    expect(normalized.slots[0]?.participantId).toBeNull();
  });

  it("clamps slot coordinates and keeps participant assignments", () => {
    const normalized = normalizeStudioStageSceneConfig("SINGLE", {
      background: "midnight",
      showLabels: false,
      slots: [
        {
          h: 400,
          id: "hero",
          participantId: "participant-1",
          shape: "circle",
          w: 2,
          x: -10,
          y: 999,
          z: 99
        }
      ]
    });

    expect(normalized).toEqual({
      background: "midnight",
      showLabels: false,
      slots: [
        {
          h: 100,
          id: "hero",
          participantId: "participant-1",
          shape: "circle",
          w: 10,
          x: 0,
          y: 100,
          z: 20
        }
      ],
      version: 1
    });
  });
});

describe("assignParticipantsToStageSlots", () => {
  it("fills stage slots in source order", () => {
    const config = normalizeStudioStageSceneConfig("INTERVIEW", {
      slots: createDefaultStudioStageSlots("INTERVIEW")
    });

    const assigned = assignParticipantsToStageSlots(config, ["host", "guest", "extra"]);

    expect(assigned.slots.map((slot) => slot.participantId)).toEqual(["host", "guest"]);
  });
});
