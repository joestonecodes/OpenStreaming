import { STUDIO_STAGE_PARTICIPANT_LIMIT, STUDIO_TOTAL_PARTICIPANT_LIMIT } from "@openstream/shared";
import { Prisma, StudioLayout, StudioParticipantState } from "@prisma/client";

import type { AppContext } from "../types/context.js";
import { randomToken, sha256 } from "./crypto.js";
import { AppError } from "./http.js";
import { serializeStudioRun, studioRunSnapshotInclude } from "./studio-runs.js";

export const studioSnapshotArgs = {
  include: {
    workspace: true,
    activeScene: true,
    scenes: {
      orderBy: {
        position: "asc" as const
      }
    },
    invites: {
      orderBy: {
        createdAt: "desc" as const
      }
    },
    participants: {
      orderBy: {
        createdAt: "asc" as const
      },
      include: {
        user: true,
        invite: true
      }
    },
    runs: {
      where: {
        endedAt: null
      },
      orderBy: {
        startedAt: "desc" as const
      },
      take: 1,
      include: studioRunSnapshotInclude
    }
  }
} satisfies Prisma.StudioDefaultArgs;

export type StudioSnapshotRecord = Prisma.StudioGetPayload<typeof studioSnapshotArgs>;

export function createDefaultStudioScenes(createdById?: string | null) {
  return [
    {
      name: "Host Focus",
      layout: StudioLayout.SINGLE,
      position: 0,
      config: {
        background: "clean",
        lowerThirdsEnabled: true
      },
      createdById: createdById ?? null
    },
    {
      name: "Interview",
      layout: StudioLayout.INTERVIEW,
      position: 1,
      config: {
        background: "split",
        labelsEnabled: true
      },
      createdById: createdById ?? null
    },
    {
      name: "Grid",
      layout: StudioLayout.GRID,
      position: 2,
      config: {
        background: "panel",
        labelsEnabled: true
      },
      createdById: createdById ?? null
    }
  ] as const;
}

export async function getStudioSnapshot(context: AppContext, studioId: string) {
  return context.prisma.studio.findUnique({
    where: { id: studioId },
    ...studioSnapshotArgs
  });
}

export function buildStudioInviteLink(appUrl: string, token: string) {
  return `${appUrl}/guest/${token}`;
}

export function assertStudioJoinCapacity(participants: Array<{ state: StudioParticipantState }>) {
  const activeCount = participants.filter((participant) => participant.state !== StudioParticipantState.LEFT).length;

  if (activeCount >= STUDIO_TOTAL_PARTICIPANT_LIMIT) {
    throw new AppError(`This studio has reached the default participant limit of ${STUDIO_TOTAL_PARTICIPANT_LIMIT}.`, 409);
  }
}

export function assertParticipantStateTransition(
  participants: Array<{ id: string; state: StudioParticipantState }>,
  participantId: string,
  nextState: StudioParticipantState
) {
  const target = participants.find((participant) => participant.id === participantId);

  if (!target) {
    throw new AppError("Participant not found.", 404);
  }

  if (nextState === StudioParticipantState.ON_STAGE && target.state !== StudioParticipantState.ON_STAGE) {
    const onStageCount = participants.filter(
      (participant) => participant.id !== participantId && participant.state === StudioParticipantState.ON_STAGE
    ).length;

    if (onStageCount >= STUDIO_STAGE_PARTICIPANT_LIMIT) {
      throw new AppError(`Only ${STUDIO_STAGE_PARTICIPANT_LIMIT} participants can be on stage at once.`, 409);
    }
  }

  return target;
}

export async function authenticateGuestParticipant(
  context: AppContext,
  participantId: string,
  accessToken: string
) {
  const participant = await context.prisma.studioParticipant.findUnique({
    where: { id: participantId },
    include: {
      studio: true
    }
  });

  if (!participant || !participant.accessTokenHash || participant.accessTokenHash !== sha256(accessToken)) {
    throw new AppError("Guest access is invalid or expired.", 401);
  }

  return participant;
}

export function issueGuestAccessToken() {
  const token = `osguest_${randomToken(18)}`;
  return {
    token,
    tokenHash: sha256(token)
  };
}

export function serializeStudioSnapshot(studio: StudioSnapshotRecord) {
  const now = new Date();
  const participants = studio.participants.map((participant) => ({
    id: participant.id,
    displayName: participant.displayName,
    participantType: participant.participantType,
    role: participant.role,
    state: participant.state,
    isReady: participant.isReady,
    notes: participant.notes,
    joinedAt: participant.joinedAt,
    lastSeenAt: participant.lastSeenAt,
    leftAt: participant.leftAt,
    user: participant.user
      ? {
          id: participant.user.id,
          name: participant.user.name,
          email: participant.user.email
        }
      : null,
    invite: participant.invite
      ? {
          id: participant.invite.id,
          label: participant.invite.label,
          email: participant.invite.email,
          role: participant.invite.role,
          expiresAt: participant.invite.expiresAt,
          revokedAt: participant.invite.revokedAt
        }
      : null
  }));

  return {
    studio: {
      id: studio.id,
      workspaceId: studio.workspaceId,
      workspaceName: studio.workspace.name,
      name: studio.name,
      description: studio.description,
      status: studio.status,
      isReusable: studio.isReusable,
      activeSceneId: studio.activeSceneId,
      settings: studio.settings,
      createdAt: studio.createdAt,
      updatedAt: studio.updatedAt
    },
    scenes: studio.scenes.map((scene) => ({
      id: scene.id,
      name: scene.name,
      layout: scene.layout,
      position: scene.position,
      config: scene.config,
      isActive: scene.id === studio.activeSceneId
    })),
    invites: studio.invites.map((invite) => ({
      id: invite.id,
      role: invite.role,
      email: invite.email,
      label: invite.label,
      expiresAt: invite.expiresAt,
      revokedAt: invite.revokedAt,
      isActive: !invite.revokedAt && invite.expiresAt > now
    })),
    participants,
    currentRun: serializeStudioRun(studio.runs[0] ?? null),
    stats: {
      greenroomCount: participants.filter((participant) => participant.state === "GREENROOM").length,
      backstageCount: participants.filter((participant) => participant.state === "BACKSTAGE").length,
      onStageCount: participants.filter((participant) => participant.state === "ON_STAGE").length,
      removedCount: participants.filter((participant) => participant.state === "REMOVED").length,
      participantCount: participants.filter((participant) => participant.state !== "LEFT").length
    }
  };
}

export async function listWorkspaceStudios(context: AppContext, workspaceId: string) {
  const studios = await context.prisma.studio.findMany({
    where: { workspaceId },
    include: {
      scenes: true,
      participants: true
    },
    orderBy: {
      updatedAt: "desc"
    }
  });

  return studios.map((studio) => ({
    id: studio.id,
    name: studio.name,
    description: studio.description,
    status: studio.status,
    isReusable: studio.isReusable,
    activeSceneId: studio.activeSceneId,
    createdAt: studio.createdAt,
    updatedAt: studio.updatedAt,
    sceneCount: studio.scenes.length,
    participantCount: studio.participants.filter((participant) => participant.state !== StudioParticipantState.LEFT).length,
    onStageCount: studio.participants.filter((participant) => participant.state === StudioParticipantState.ON_STAGE).length
  }));
}
