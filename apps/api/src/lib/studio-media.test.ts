import { StudioParticipantState, StudioParticipantType, StudioRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  buildStudioParticipantIdentity,
  buildStudioRoomName,
  mapWorkspaceRoleToStudioRole,
  normalizeMemberJoinState
} from "./studio-media.js";

describe("studio media helpers", () => {
  it("builds a stable room name", () => {
    expect(buildStudioRoomName("abc123")).toBe("studio-abc123");
  });

  it("builds a stable participant identity", () => {
    expect(buildStudioParticipantIdentity(StudioParticipantType.GUEST, "part_1")).toBe("studio:guest:part_1");
  });

  it("maps owner-like workspace roles to host", () => {
    expect(mapWorkspaceRoleToStudioRole("owner")).toBe(StudioRole.HOST);
    expect(mapWorkspaceRoleToStudioRole("host")).toBe(StudioRole.HOST);
  });

  it("maps operational roles to producer", () => {
    expect(mapWorkspaceRoleToStudioRole("producer")).toBe(StudioRole.PRODUCER);
    expect(mapWorkspaceRoleToStudioRole("guest-manager")).toBe(StudioRole.PRODUCER);
  });

  it("moves returned members into backstage by default", () => {
    expect(normalizeMemberJoinState(StudioParticipantState.LEFT)).toBe(StudioParticipantState.BACKSTAGE);
    expect(normalizeMemberJoinState(StudioParticipantState.REMOVED)).toBe(StudioParticipantState.BACKSTAGE);
  });

  it("preserves active member lane assignments", () => {
    expect(normalizeMemberJoinState(StudioParticipantState.ON_STAGE)).toBe(StudioParticipantState.ON_STAGE);
  });
});
