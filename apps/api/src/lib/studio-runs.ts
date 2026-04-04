import {
  BroadcastEventStatus,
  Prisma,
  StudioRunDestinationState,
  StudioRunStatus,
  StudioStatus
} from "@prisma/client";

import type { AppContext } from "../types/context.js";
import { asJson } from "./json.js";

type DbClient = Pick<AppContext, "prisma">["prisma"] | Prisma.TransactionClient;

export const studioRunSnapshotInclude = {
  event: {
    select: {
      id: true,
      title: true,
      status: true,
      scheduledFor: true
    }
  },
  destinations: {
    orderBy: {
      position: "asc" as const
    }
  },
  timeline: {
    orderBy: {
      occurredAt: "desc" as const
    },
    take: 8,
    include: {
      actor: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      participant: {
        select: {
          id: true,
          displayName: true,
          role: true,
          state: true
        }
      },
      scene: {
        select: {
          id: true,
          name: true
        }
      }
    }
  }
} satisfies Prisma.StudioRunInclude;

export type StudioRunSnapshotRecord = Prisma.StudioRunGetPayload<{
  include: typeof studioRunSnapshotInclude;
}>;

function eventPriority(status: BroadcastEventStatus) {
  if (status === BroadcastEventStatus.LIVE) {
    return 0;
  }

  if (status === BroadcastEventStatus.SCHEDULED) {
    return 1;
  }

  if (status === BroadcastEventStatus.DRAFT) {
    return 2;
  }

  return 3;
}

function mapStudioStatusToRunStatus(status: StudioStatus) {
  return status === StudioStatus.LIVE ? StudioRunStatus.LIVE : StudioRunStatus.REHEARSAL;
}

function mapStudioStatusToDestinationState(status: StudioStatus) {
  return status === StudioStatus.LIVE ? StudioRunDestinationState.STANDBY : StudioRunDestinationState.READY;
}

async function findFocusEvent(client: DbClient, studioId: string) {
  const events = await client.broadcastEvent.findMany({
    where: {
      studioId
    },
    include: {
      destinations: {
        orderBy: {
          position: "asc"
        },
        include: {
          destination: true
        }
      }
    }
  });

  return [...events].sort((left, right) => {
    const priority = eventPriority(left.status) - eventPriority(right.status);
    if (priority !== 0) {
      return priority;
    }

    const leftTimestamp = left.scheduledFor ?? left.updatedAt;
    const rightTimestamp = right.scheduledFor ?? right.updatedAt;
    return rightTimestamp.toISOString().localeCompare(leftTimestamp.toISOString());
  })[0] ?? null;
}

export async function getCurrentStudioRun(client: DbClient, studioId: string) {
  return client.studioRun.findFirst({
    where: {
      studioId,
      endedAt: null
    },
    orderBy: {
      startedAt: "desc"
    },
    include: studioRunSnapshotInclude
  });
}

export async function ensureStudioRunForStatus(
  client: DbClient,
  input: {
    actorId?: string | null;
    status: StudioStatus;
    studioId: string;
    workspaceId: string;
  }
) {
  const openRun = await getCurrentStudioRun(client, input.studioId);

  if (input.status === StudioStatus.DRAFT) {
    return openRun;
  }

  if (input.status === StudioStatus.ENDED) {
    if (!openRun) {
      return null;
    }

    return client.studioRun.update({
      where: { id: openRun.id },
      data: {
        status: StudioRunStatus.ENDED,
        endedAt: new Date(),
        destinations: {
          updateMany: {
            where: {},
            data: {
              state: StudioRunDestinationState.ENDED,
              healthNote: "Run ended."
            }
          }
        },
        timeline: {
          create: {
            actorId: input.actorId ?? null,
            eventType: "run.ended",
            message: "Run ended."
          }
        }
      },
      include: studioRunSnapshotInclude
    });
  }

  const nextRunStatus = mapStudioStatusToRunStatus(input.status);
  const nextDestinationState = mapStudioStatusToDestinationState(input.status);

  if (openRun) {
    if (openRun.status === nextRunStatus) {
      return openRun;
    }

    return client.studioRun.update({
      where: { id: openRun.id },
      data: {
        status: nextRunStatus,
        destinations: {
          updateMany: {
            where: {
              state: {
                not: StudioRunDestinationState.FAILED
              }
            },
            data: {
              state: nextDestinationState,
              healthNote:
                nextRunStatus === StudioRunStatus.LIVE ? "Standing by for live egress." : "Ready during rehearsal."
            }
          }
        },
        timeline: {
          create: {
            actorId: input.actorId ?? null,
            eventType: "run.status_changed",
            message: nextRunStatus === StudioRunStatus.LIVE ? "Run moved to live mode." : "Run moved to rehearsal mode."
          }
        }
      },
      include: studioRunSnapshotInclude
    });
  }

  const focusEvent = await findFocusEvent(client, input.studioId);

  return client.studioRun.create({
    data: {
      workspaceId: input.workspaceId,
      studioId: input.studioId,
      eventId: focusEvent?.id ?? null,
      startedById: input.actorId ?? null,
      status: nextRunStatus,
      destinations: {
        create:
          focusEvent?.destinations.map((mapping) => ({
            destinationId: mapping.destinationId,
            eventDestinationId: mapping.id,
            position: mapping.position,
            name: mapping.destination.name,
            provider: mapping.destination.provider,
            state: nextDestinationState,
            healthNote:
              nextRunStatus === StudioRunStatus.LIVE ? "Standing by for live egress." : "Ready during rehearsal."
          })) ?? []
      },
      timeline: {
        create: {
          actorId: input.actorId ?? null,
          eventType: "run.started",
          message:
            nextRunStatus === StudioRunStatus.LIVE
              ? "Run started in live mode."
              : "Run started in rehearsal mode.",
          metadata: asJson({
            eventId: focusEvent?.id ?? null
          })
        }
      }
    },
    include: studioRunSnapshotInclude
  });
}

export async function appendStudioRunEvent(
  client: DbClient,
  input: {
    actorId?: string | null;
    eventType: string;
    message: string;
    metadata?: Record<string, unknown>;
    participantId?: string | null;
    sceneId?: string | null;
    studioId: string;
  }
) {
  const openRun = await client.studioRun.findFirst({
    where: {
      studioId: input.studioId,
      endedAt: null
    },
    select: {
      id: true
    }
  });

  if (!openRun) {
    return null;
  }

  return client.studioRunEvent.create({
    data: {
      runId: openRun.id,
      actorId: input.actorId ?? null,
      participantId: input.participantId ?? null,
      sceneId: input.sceneId ?? null,
      eventType: input.eventType,
      message: input.message,
      metadata: asJson(input.metadata ?? {})
    }
  });
}

export function serializeStudioRun(run: StudioRunSnapshotRecord | null) {
  if (!run) {
    return null;
  }

  return {
    id: run.id,
    status: run.status,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    event: run.event
      ? {
          id: run.event.id,
          title: run.event.title,
          status: run.event.status,
          scheduledFor: run.event.scheduledFor
        }
      : null,
    outputs: run.destinations.map((destination) => ({
      id: destination.id,
      destinationId: destination.destinationId,
      eventDestinationId: destination.eventDestinationId,
      position: destination.position,
      name: destination.name,
      provider: destination.provider,
      state: destination.state,
      healthNote: destination.healthNote,
      lastError: destination.lastError,
      retryCount: destination.retryCount
    })),
    timeline: run.timeline.map((entry) => ({
      id: entry.id,
      eventType: entry.eventType,
      message: entry.message,
      occurredAt: entry.occurredAt,
      actor: entry.actor
        ? {
            id: entry.actor.id,
            name: entry.actor.name,
            email: entry.actor.email
          }
        : null,
      scene: entry.scene
        ? {
            id: entry.scene.id,
            name: entry.scene.name
          }
        : null,
      participant: entry.participant
        ? {
            id: entry.participant.id,
            displayName: entry.participant.displayName,
            role: entry.participant.role,
            state: entry.participant.state
          }
        : null,
      metadata: entry.metadata
    }))
  };
}
