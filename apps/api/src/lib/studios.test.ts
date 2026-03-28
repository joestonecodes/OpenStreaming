import { StudioParticipantState } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { AppError } from "./http.js";
import { assertParticipantStateTransition, assertStudioJoinCapacity, buildStudioInviteLink } from "./studios.js";

describe("assertStudioJoinCapacity", () => {
  it("allows joins when the studio is under capacity", () => {
    expect(() =>
      assertStudioJoinCapacity(
        Array.from({ length: 14 }, () => ({
          state: StudioParticipantState.GREENROOM
        }))
      )
    ).not.toThrow();
  });

  it("blocks joins when the studio reaches the total participant limit", () => {
    expect(() =>
      assertStudioJoinCapacity(
        Array.from({ length: 15 }, () => ({
          state: StudioParticipantState.BACKSTAGE
        }))
      )
    ).toThrow(AppError);
  });
});

describe("assertParticipantStateTransition", () => {
  it("allows an on-stage transition when capacity exists", () => {
    expect(
      assertParticipantStateTransition(
        [
          { id: "target", state: StudioParticipantState.GREENROOM },
          { id: "peer", state: StudioParticipantState.ON_STAGE }
        ],
        "target",
        StudioParticipantState.ON_STAGE
      )
    ).toEqual({
      id: "target",
      state: StudioParticipantState.GREENROOM
    });
  });

  it("blocks an on-stage transition when the stage is full", () => {
    const participants = [
      { id: "target", state: StudioParticipantState.BACKSTAGE },
      ...Array.from({ length: 10 }, (_, index) => ({
        id: `live-${index}`,
        state: StudioParticipantState.ON_STAGE
      }))
    ];

    expect(() => assertParticipantStateTransition(participants, "target", StudioParticipantState.ON_STAGE)).toThrow(AppError);
  });
});

describe("buildStudioInviteLink", () => {
  it("builds the guest join URL", () => {
    expect(buildStudioInviteLink("http://localhost:3000", "abc123")).toBe("http://localhost:3000/guest/abc123");
  });
});
