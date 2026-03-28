import { Prisma, type BroadcastEventMode, type BroadcastEventStatus } from "@prisma/client";
import { broadcastEventRecurrences, type WebhookEvent } from "@openstream/shared";

import type { AppContext } from "../types/context.js";
import { AppError } from "./http.js";
import { buildUniqueSlug } from "./slug.js";

export const broadcastEventArgs = {
  include: {
    studio: {
      select: {
        id: true,
        name: true
      }
    },
    thumbnailAsset: {
      select: {
        id: true,
        name: true,
        kind: true,
        contentType: true,
        status: true
      }
    },
    prerecordedAsset: {
      select: {
        id: true,
        name: true,
        kind: true,
        contentType: true,
        status: true
      }
    },
    countdownAsset: {
      select: {
        id: true,
        name: true,
        kind: true,
        contentType: true,
        status: true
      }
    },
    destinations: {
      orderBy: {
        position: "asc"
      },
      include: {
        destination: {
          select: {
            id: true,
            name: true,
            provider: true,
            rtmpUrl: true
          }
        }
      }
    }
  }
} satisfies Prisma.BroadcastEventDefaultArgs;

export type BroadcastEventRecord = Prisma.BroadcastEventGetPayload<typeof broadcastEventArgs>;

type BroadcastEventDraftInput = {
  countdownSeconds?: number | null;
  mode: BroadcastEventMode;
  prerecordedAssetId?: string | null;
  recurrence: (typeof broadcastEventRecurrences)[number];
  scheduledFor?: Date | null;
  studioId?: string | null;
  trimEndSeconds?: number | null;
  trimStartSeconds?: number | null;
};

const transitionMap: Record<BroadcastEventStatus, BroadcastEventStatus[]> = {
  DRAFT: ["DRAFT", "SCHEDULED", "CANCELLED"],
  SCHEDULED: ["DRAFT", "SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"],
  LIVE: ["LIVE", "COMPLETED", "CANCELLED"],
  COMPLETED: ["COMPLETED"],
  CANCELLED: ["CANCELLED", "DRAFT", "SCHEDULED"]
};

export async function listWorkspaceBroadcastEvents(context: AppContext, workspaceId: string) {
  const events = await context.prisma.broadcastEvent.findMany({
    where: { workspaceId },
    ...broadcastEventArgs,
    orderBy: [{ scheduledFor: "asc" }, { createdAt: "desc" }]
  });

  return events.map(serializeBroadcastEvent);
}

export async function getBroadcastEvent(context: AppContext, eventId: string) {
  return context.prisma.broadcastEvent.findUnique({
    where: { id: eventId },
    ...broadcastEventArgs
  });
}

export function serializeBroadcastEvent(event: BroadcastEventRecord) {
  const tags = Array.isArray(event.tags) ? event.tags.filter((tag): tag is string => typeof tag === "string") : [];
  const metadata =
    event.metadata && typeof event.metadata === "object" && !Array.isArray(event.metadata)
      ? (event.metadata as Record<string, unknown>)
      : {};

  return {
    id: event.id,
    workspaceId: event.workspaceId,
    studioId: event.studioId,
    studioName: event.studio?.name ?? null,
    duplicatedFromId: event.duplicatedFromId,
    seriesId: event.seriesId,
    title: event.title,
    slug: event.slug,
    description: event.description,
    status: event.status,
    mode: event.mode,
    privacy: event.privacy,
    scheduledFor: event.scheduledFor,
    expectedDurationMin: event.expectedDurationMin,
    tags,
    metadata,
    createdAt: event.createdAt,
    updatedAt: event.updatedAt,
    destinationCount: event.destinations.length,
    destinations: event.destinations.map((mapping) => ({
      id: mapping.id,
      position: mapping.position,
      metadata: mapping.metadata,
      destination: mapping.destination
    })),
    assets: {
      thumbnail: event.thumbnailAsset,
      prerecorded: event.prerecordedAsset,
      countdown: event.countdownAsset
    }
  };
}

export function assertBroadcastEventInput(input: BroadcastEventDraftInput) {
  if (input.mode === "LIVE_STUDIO" && !input.studioId) {
    throw new AppError("Live studio events must be linked to a studio.", 400);
  }

  if (input.mode === "PRE_RECORDED" && !input.prerecordedAssetId) {
    throw new AppError("Pre-recorded events must include a ready source asset.", 400);
  }

  if (input.recurrence !== "NONE" && !input.scheduledFor) {
    throw new AppError("Recurring events need a scheduled start time.", 400);
  }

  if ((input.countdownSeconds ?? 0) < 0) {
    throw new AppError("Countdown seconds cannot be negative.", 400);
  }

  if ((input.trimStartSeconds ?? 0) < 0 || (input.trimEndSeconds ?? 0) < 0) {
    throw new AppError("Trim points cannot be negative.", 400);
  }

  if (
    input.trimEndSeconds !== undefined &&
    input.trimEndSeconds !== null &&
    input.trimStartSeconds !== undefined &&
    input.trimStartSeconds !== null &&
    input.trimEndSeconds <= input.trimStartSeconds
  ) {
    throw new AppError("Trim end must be greater than trim start.", 400);
  }
}

export function assertBroadcastEventStatusTransition(currentStatus: BroadcastEventStatus, nextStatus: BroadcastEventStatus) {
  if (!transitionMap[currentStatus].includes(nextStatus)) {
    throw new AppError(`Cannot change an event from ${currentStatus} to ${nextStatus}.`, 409);
  }
}

export function buildEventScheduleSeries(
  scheduledFor: Date,
  recurrence: (typeof broadcastEventRecurrences)[number],
  occurrences: number
) {
  if (occurrences < 1 || occurrences > 24) {
    throw new AppError("Occurrences must be between 1 and 24.", 400);
  }

  const dates = [new Date(scheduledFor)];

  for (let index = 1; index < occurrences; index += 1) {
    const next = new Date(dates[index - 1]!);
    if (recurrence === "DAILY") {
      next.setDate(next.getDate() + 1);
    } else if (recurrence === "WEEKLY") {
      next.setDate(next.getDate() + 7);
    } else if (recurrence === "MONTHLY") {
      next.setMonth(next.getMonth() + 1);
    }
    dates.push(next);
  }

  return recurrence === "NONE" ? dates.slice(0, 1) : dates;
}

export async function generateWorkspaceEventSlug(
  client: Pick<AppContext, "prisma">["prisma"] | Prisma.TransactionClient,
  workspaceId: string,
  title: string,
  scheduledFor?: Date | null
) {
  const dateSuffix = scheduledFor ? scheduledFor.toISOString().slice(0, 10) : undefined;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = attempt === 0 ? dateSuffix : [dateSuffix, `${attempt + 1}`].filter(Boolean).join("-");
    const slug = buildUniqueSlug(title, suffix);
    const existing = await client.broadcastEvent.findUnique({
      where: {
        workspaceId_slug: {
          workspaceId,
          slug
        }
      },
      select: { id: true }
    });

    if (!existing) {
      return slug;
    }
  }

  return buildUniqueSlug(title, Date.now().toString(36));
}

export function normalizeEventTags(tags: string[]) {
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const tag of tags) {
    const next = tag.trim();
    if (!next) {
      continue;
    }

    const fingerprint = next.toLowerCase();
    if (seen.has(fingerprint)) {
      continue;
    }

    seen.add(fingerprint);
    normalized.push(next);
  }

  return normalized;
}

export async function requireWorkspaceStudio(context: AppContext, workspaceId: string, studioId: string) {
  const studio = await context.prisma.studio.findFirst({
    where: {
      id: studioId,
      workspaceId
    },
    select: {
      id: true,
      name: true
    }
  });

  if (!studio) {
    throw new AppError("Studio not found in this workspace.", 404);
  }

  return studio;
}

export async function requireWorkspaceAsset(
  context: AppContext,
  workspaceId: string,
  assetId: string,
  options?: {
    allowAnyReadyAsset?: boolean;
    requireImage?: boolean;
    requireVideo?: boolean;
  }
) {
  const asset = await context.prisma.asset.findFirst({
    where: {
      id: assetId,
      workspaceId,
      deletedAt: null
    },
    select: {
      id: true,
      name: true,
      kind: true,
      contentType: true,
      status: true
    }
  });

  if (!asset) {
    throw new AppError("Asset not found in this workspace.", 404);
  }

  if (asset.status !== "ready") {
    throw new AppError("Only ready assets can be attached to events.", 400);
  }

  if (options?.requireImage && !asset.contentType.startsWith("image/")) {
    throw new AppError("Thumbnail assets must be images.", 400);
  }

  if (options?.requireVideo && !asset.contentType.startsWith("video/")) {
    throw new AppError("Pre-recorded source assets must be videos.", 400);
  }

  if (!options?.allowAnyReadyAsset && !options?.requireImage && !options?.requireVideo) {
    throw new AppError("Asset validation rules were not configured.", 500);
  }

  return asset;
}

export async function requireWorkspaceDestinations(context: AppContext, workspaceId: string, destinationIds: string[]) {
  if (!destinationIds.length) {
    return [];
  }

  const destinations = await context.prisma.destination.findMany({
    where: {
      workspaceId,
      id: {
        in: destinationIds
      }
    },
    select: {
      id: true,
      name: true,
      provider: true,
      rtmpUrl: true
    }
  });

  if (destinations.length !== new Set(destinationIds).size) {
    throw new AppError("One or more destinations were not found in this workspace.", 404);
  }

  return destinations;
}

export async function listSeriesEvents(context: AppContext, workspaceId: string, seriesId: string | null) {
  if (!seriesId) {
    return [];
  }

  const events = await context.prisma.broadcastEvent.findMany({
    where: {
      workspaceId,
      seriesId
    },
    ...broadcastEventArgs,
    orderBy: [{ scheduledFor: "asc" }, { createdAt: "asc" }]
  });

  return events.map(serializeBroadcastEvent);
}

export function getEventWebhookName(kind: "created" | "updated" | "deleted" | "status"): WebhookEvent {
  const names = {
    created: "event.created",
    updated: "event.updated",
    deleted: "event.deleted",
    status: "event.status_changed"
  } as const satisfies Record<"created" | "updated" | "deleted" | "status", WebhookEvent>;

  return names[kind];
}
