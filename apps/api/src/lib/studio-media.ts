import { StudioParticipantState, StudioParticipantType, StudioRole } from "@prisma/client";
import { AccessToken } from "livekit-server-sdk";

import type { AppContext } from "../types/context.js";

export function buildStudioRoomName(studioId: string) {
  return `studio-${studioId}`;
}

export function buildStudioParticipantIdentity(participantType: StudioParticipantType, participantId: string) {
  return `studio:${participantType.toLowerCase()}:${participantId}`;
}

export function mapWorkspaceRoleToStudioRole(roleKey: string) {
  return roleKey === "owner" || roleKey === "admin" || roleKey === "host" ? StudioRole.HOST : StudioRole.PRODUCER;
}

export function normalizeMemberJoinState(currentState: StudioParticipantState | null | undefined) {
  if (!currentState || currentState === StudioParticipantState.LEFT || currentState === StudioParticipantState.REMOVED) {
    return StudioParticipantState.BACKSTAGE;
  }

  return currentState;
}

export async function issueStudioMediaToken(context: AppContext, input: {
  displayName: string;
  identity: string;
  metadata: Record<string, unknown>;
  roomName: string;
}) {
  const token = new AccessToken(context.config.LIVEKIT_API_KEY, context.config.LIVEKIT_API_SECRET, {
    identity: input.identity,
    name: input.displayName,
    ttl: "30m"
  });

  token.metadata = JSON.stringify(input.metadata);
  token.addGrant({
    roomJoin: true,
    room: input.roomName,
    canPublish: true,
    canPublishData: true,
    canSubscribe: true
  });

  return token.toJwt();
}

export async function upsertStudioMemberParticipant(context: AppContext, input: {
  roleKey: string;
  studioId: string;
  user: {
    id: string;
    name: string;
  };
}) {
  const existing = await context.prisma.studioParticipant.findFirst({
    where: {
      studioId: input.studioId,
      userId: input.user.id,
      participantType: StudioParticipantType.MEMBER
    },
    orderBy: {
      updatedAt: "desc"
    }
  });
  const studioRole = mapWorkspaceRoleToStudioRole(input.roleKey);

  if (existing) {
    return context.prisma.studioParticipant.update({
      where: { id: existing.id },
      data: {
        displayName: input.user.name,
        role: studioRole,
        state: normalizeMemberJoinState(existing.state),
        isReady: true,
        leftAt: null,
        lastSeenAt: new Date(),
        joinedAt:
          existing.state === StudioParticipantState.LEFT || existing.state === StudioParticipantState.REMOVED
            ? new Date()
            : existing.joinedAt
      }
    });
  }

  return context.prisma.studioParticipant.create({
    data: {
      studioId: input.studioId,
      userId: input.user.id,
      displayName: input.user.name,
      participantType: StudioParticipantType.MEMBER,
      role: studioRole,
      state: StudioParticipantState.BACKSTAGE,
      isReady: true,
      lastSeenAt: new Date()
    }
  });
}
