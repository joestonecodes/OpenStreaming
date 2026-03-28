import { describe, expect, it } from "vitest";

import { AppError } from "./http.js";
import {
  assertBroadcastEventInput,
  assertBroadcastEventStatusTransition,
  buildEventScheduleSeries,
  normalizeEventTags
} from "./broadcast-events.js";

describe("assertBroadcastEventInput", () => {
  it("requires a studio for live studio events", () => {
    expect(() =>
      assertBroadcastEventInput({
        mode: "LIVE_STUDIO",
        recurrence: "NONE"
      })
    ).toThrow(AppError);
  });

  it("requires a prerecorded asset for prerecorded events", () => {
    expect(() =>
      assertBroadcastEventInput({
        mode: "PRE_RECORDED",
        recurrence: "NONE"
      })
    ).toThrow(AppError);
  });

  it("rejects reversed trim points", () => {
    expect(() =>
      assertBroadcastEventInput({
        mode: "PRE_RECORDED",
        prerecordedAssetId: "asset_1",
        recurrence: "NONE",
        trimStartSeconds: 90,
        trimEndSeconds: 30
      })
    ).toThrow(AppError);
  });
});

describe("assertBroadcastEventStatusTransition", () => {
  it("allows moving a draft to scheduled", () => {
    expect(() => assertBroadcastEventStatusTransition("DRAFT", "SCHEDULED")).not.toThrow();
  });

  it("blocks moving a completed event back to live", () => {
    expect(() => assertBroadcastEventStatusTransition("COMPLETED", "LIVE")).toThrow(AppError);
  });
});

describe("buildEventScheduleSeries", () => {
  it("creates weekly recurring dates", () => {
    const dates = buildEventScheduleSeries(new Date("2026-03-27T18:00:00.000Z"), "WEEKLY", 3);
    expect(dates.map((value) => value.toISOString())).toEqual([
      "2026-03-27T18:00:00.000Z",
      "2026-04-03T18:00:00.000Z",
      "2026-04-10T18:00:00.000Z"
    ]);
  });

  it("returns a single date for non-recurring events", () => {
    const dates = buildEventScheduleSeries(new Date("2026-03-27T18:00:00.000Z"), "NONE", 1);
    expect(dates).toHaveLength(1);
  });
});

describe("normalizeEventTags", () => {
  it("deduplicates tags case-insensitively while preserving readable casing", () => {
    expect(normalizeEventTags([" Launch ", "launch", "OpenStream"])).toEqual(["Launch", "OpenStream"]);
  });
});
