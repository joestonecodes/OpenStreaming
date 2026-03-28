import type { FastifyInstance } from "fastify";

import { broadcastEventModes, broadcastEventPrivacies, broadcastEventRecurrences, broadcastEventStatuses } from "@openstream/shared";
import { z } from "zod";

import type { AppContext } from "../types/context.js";
import { requireCsrf, requireSessionUser } from "../lib/auth.js";
import {
  assertBroadcastEventInput,
  assertBroadcastEventStatusTransition,
  buildEventScheduleSeries,
  broadcastEventArgs,
  generateWorkspaceEventSlug,
  getBroadcastEvent,
  getEventWebhookName,
  listSeriesEvents,
  listWorkspaceBroadcastEvents,
  normalizeEventTags,
  requireWorkspaceAsset,
  requireWorkspaceDestinations,
  requireWorkspaceStudio,
  serializeBroadcastEvent
} from "../lib/broadcast-events.js";
import { writeAuditLog } from "../lib/audit.js";
import { randomToken } from "../lib/crypto.js";
import { dispatchWebhookEvent } from "../lib/events.js";
import { AppError } from "../lib/http.js";
import { asJson } from "../lib/json.js";
import { requireWorkspacePermission } from "../lib/rbac.js";

const workspaceParamsSchema = z.object({
  workspaceId: z.string().min(1)
});

const eventParamsSchema = z.object({
  workspaceId: z.string().min(1),
  eventId: z.string().min(1)
});

const recurrenceSchema = z.object({
  frequency: z.enum(broadcastEventRecurrences).default("NONE"),
  occurrences: z.number().int().min(1).max(24).default(1)
});

const metadataSchema = z.object({
  countdownSeconds: z.number().int().min(0).max(7200).optional().nullable(),
  trimStartSeconds: z.number().int().min(0).max(86400).optional().nullable(),
  trimEndSeconds: z.number().int().min(0).max(86400).optional().nullable(),
  registrationRequired: z.boolean().optional(),
  notes: z.string().max(500).optional().nullable()
});

const eventWriteSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().max(4000).optional().nullable(),
  mode: z.enum(broadcastEventModes),
  privacy: z.enum(broadcastEventPrivacies).default("UNLISTED"),
  studioId: z.string().min(1).optional().nullable(),
  scheduledFor: z.string().datetime().optional().nullable(),
  expectedDurationMin: z.number().int().min(1).max(1440).optional().nullable(),
  destinationIds: z.array(z.string().min(1)).default([]),
  tags: z.array(z.string().min(1).max(40)).max(12).default([]),
  thumbnailAssetId: z.string().min(1).optional().nullable(),
  prerecordedAssetId: z.string().min(1).optional().nullable(),
  countdownAssetId: z.string().min(1).optional().nullable(),
  recurrence: recurrenceSchema.default({
    frequency: "NONE",
    occurrences: 1
  }),
  metadata: metadataSchema.default({})
});

const statusSchema = z.object({
  status: z.enum(broadcastEventStatuses)
});

const duplicateSchema = z.object({
  scheduledFor: z.string().datetime().optional().nullable()
});

export async function registerEventRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/workspaces/:workspaceId/events", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = workspaceParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");

    return listWorkspaceBroadcastEvents(context, workspaceId);
  });

  app.post("/workspaces/:workspaceId/events", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = workspaceParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = eventWriteSchema.parse(request.body);
    const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : null;

    assertBroadcastEventInput({
      mode: input.mode,
      studioId: input.studioId,
      prerecordedAssetId: input.prerecordedAssetId,
      scheduledFor,
      recurrence: input.recurrence.frequency,
      countdownSeconds: input.metadata.countdownSeconds,
      trimStartSeconds: input.metadata.trimStartSeconds,
      trimEndSeconds: input.metadata.trimEndSeconds
    });

    if (input.studioId) {
      await requireWorkspaceStudio(context, workspaceId, input.studioId);
    }
    if (input.thumbnailAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.thumbnailAssetId, { requireImage: true });
    }
    if (input.prerecordedAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.prerecordedAssetId, { requireVideo: true });
    }
    if (input.countdownAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.countdownAssetId, { allowAnyReadyAsset: true });
    }

    const uniqueDestinationIds = Array.from(new Set(input.destinationIds));
    await requireWorkspaceDestinations(context, workspaceId, uniqueDestinationIds);

    const scheduleDates = scheduledFor ? buildEventScheduleSeries(scheduledFor, input.recurrence.frequency, input.recurrence.occurrences) : [null];
    const seriesId = input.recurrence.frequency !== "NONE" && scheduleDates.length > 1 ? `series_${randomToken(10)}` : null;
    const tags = normalizeEventTags(input.tags);
    const metadata = asJson({
      countdownSeconds: input.metadata.countdownSeconds ?? null,
      trimStartSeconds: input.metadata.trimStartSeconds ?? null,
      trimEndSeconds: input.metadata.trimEndSeconds ?? null,
      registrationRequired: input.metadata.registrationRequired ?? false,
      notes: input.metadata.notes ?? null,
      recurrence: input.recurrence
    });

    const created = await context.prisma.$transaction(async (tx) => {
      const results = [];

      for (const [position, eventDate] of scheduleDates.entries()) {
        const slug = await generateWorkspaceEventSlug(tx, workspaceId, input.title, eventDate);
        const event = await tx.broadcastEvent.create({
          data: {
            workspaceId,
            studioId: input.mode === "LIVE_STUDIO" ? input.studioId ?? null : null,
            createdById: user.id,
            thumbnailAssetId: input.thumbnailAssetId ?? null,
            prerecordedAssetId: input.mode === "PRE_RECORDED" ? input.prerecordedAssetId ?? null : null,
            countdownAssetId: input.countdownAssetId ?? null,
            seriesId,
            title: input.title,
            slug,
            description: input.description ?? null,
            status: eventDate ? "SCHEDULED" : "DRAFT",
            mode: input.mode,
            privacy: input.privacy,
            scheduledFor: eventDate,
            expectedDurationMin: input.expectedDurationMin ?? null,
            tags: asJson(tags),
            metadata,
            destinations: {
              create: uniqueDestinationIds.map((destinationId, destinationPosition) => ({
                destination: {
                  connect: {
                    id: destinationId
                  }
                },
                position: destinationPosition,
                metadata: asJson({
                  source: "workspace"
                })
              }))
            }
          },
          ...broadcastEventArgs
        });

        results[position] = event;
      }

      return results;
    });

    for (const event of created) {
      await writeAuditLog(context, {
        workspaceId,
        actorId: user.id,
        action: "event.created",
        targetType: "broadcast_event",
        targetId: event.id,
        metadata: {
          title: event.title,
          mode: event.mode,
          scheduledFor: event.scheduledFor
        }
      });

      await dispatchWebhookEvent(context, workspaceId, getEventWebhookName("created"), {
        eventId: event.id,
        workspaceId,
        title: event.title,
        status: event.status
      });
    }

    return {
      ok: true,
      events: created.map(serializeBroadcastEvent)
    };
  });

  app.get("/workspaces/:workspaceId/events/:eventId", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId, eventId } = eventParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");

    const event = await requireWorkspaceEvent(context, workspaceId, eventId);
    const seriesEvents = await listSeriesEvents(context, workspaceId, event.seriesId);

    return {
      event: serializeBroadcastEvent(event),
      seriesEvents
    };
  });

  app.patch("/workspaces/:workspaceId/events/:eventId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, eventId } = eventParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = eventWriteSchema.parse(request.body);
    const existing = await requireWorkspaceEvent(context, workspaceId, eventId);
    const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : null;

    assertBroadcastEventInput({
      mode: input.mode,
      studioId: input.studioId,
      prerecordedAssetId: input.prerecordedAssetId,
      scheduledFor,
      recurrence: "NONE",
      countdownSeconds: input.metadata.countdownSeconds,
      trimStartSeconds: input.metadata.trimStartSeconds,
      trimEndSeconds: input.metadata.trimEndSeconds
    });

    if (input.studioId) {
      await requireWorkspaceStudio(context, workspaceId, input.studioId);
    }
    if (input.thumbnailAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.thumbnailAssetId, { requireImage: true });
    }
    if (input.prerecordedAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.prerecordedAssetId, { requireVideo: true });
    }
    if (input.countdownAssetId) {
      await requireWorkspaceAsset(context, workspaceId, input.countdownAssetId, { allowAnyReadyAsset: true });
    }

    const uniqueDestinationIds = Array.from(new Set(input.destinationIds));
    await requireWorkspaceDestinations(context, workspaceId, uniqueDestinationIds);
    const tags = normalizeEventTags(input.tags);

    const nextStatus =
      scheduledFor === null && existing.status === "SCHEDULED" ? "DRAFT" : scheduledFor && existing.status === "DRAFT" ? "SCHEDULED" : existing.status;

    const updated = await context.prisma.$transaction(async (tx) => {
      await tx.broadcastEventDestination.deleteMany({
        where: { eventId }
      });

      return tx.broadcastEvent.update({
        where: { id: eventId },
        data: {
          studioId: input.mode === "LIVE_STUDIO" ? input.studioId ?? null : null,
          thumbnailAssetId: input.thumbnailAssetId ?? null,
          prerecordedAssetId: input.mode === "PRE_RECORDED" ? input.prerecordedAssetId ?? null : null,
          countdownAssetId: input.countdownAssetId ?? null,
          title: input.title,
          description: input.description ?? null,
          status: nextStatus,
          mode: input.mode,
          privacy: input.privacy,
          scheduledFor,
          expectedDurationMin: input.expectedDurationMin ?? null,
          tags: asJson(tags),
          metadata: asJson({
            countdownSeconds: input.metadata.countdownSeconds ?? null,
            trimStartSeconds: input.metadata.trimStartSeconds ?? null,
            trimEndSeconds: input.metadata.trimEndSeconds ?? null,
            registrationRequired: input.metadata.registrationRequired ?? false,
            notes: input.metadata.notes ?? null,
            recurrence: existing.seriesId
              ? {
                  frequency: "SERIES_MEMBER"
                }
              : {
                  frequency: "NONE"
                }
          }),
          destinations: {
            create: uniqueDestinationIds.map((destinationId, position) => ({
              destination: {
                connect: {
                  id: destinationId
                }
              },
              position,
              metadata: asJson({
                source: "workspace"
              })
            }))
          }
        },
        ...broadcastEventArgs
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "event.updated",
      targetType: "broadcast_event",
      targetId: updated.id,
      metadata: {
        title: updated.title,
        status: updated.status
      }
    });

    await dispatchWebhookEvent(context, workspaceId, getEventWebhookName("updated"), {
      eventId: updated.id,
      workspaceId,
      title: updated.title,
      status: updated.status
    });

    return {
      ok: true,
      event: serializeBroadcastEvent(updated)
    };
  });

  app.post("/workspaces/:workspaceId/events/:eventId/status", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, eventId } = eventParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = statusSchema.parse(request.body);

    const event = await requireWorkspaceEvent(context, workspaceId, eventId);
    if (input.status === "SCHEDULED" && !event.scheduledFor) {
      throw new AppError("Scheduled events need a scheduled start time.", 400);
    }

    assertBroadcastEventStatusTransition(event.status, input.status);

    const updated = await context.prisma.broadcastEvent.update({
      where: { id: event.id },
      data: {
        status: input.status
      },
      ...broadcastEventArgs
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "event.status_changed",
      targetType: "broadcast_event",
      targetId: updated.id,
      metadata: {
        previousStatus: event.status,
        nextStatus: updated.status
      }
    });

    await dispatchWebhookEvent(context, workspaceId, getEventWebhookName("status"), {
      eventId: updated.id,
      workspaceId,
      previousStatus: event.status,
      status: updated.status
    });

    return {
      ok: true,
      event: serializeBroadcastEvent(updated)
    };
  });

  app.post("/workspaces/:workspaceId/events/:eventId/duplicate", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, eventId } = eventParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = duplicateSchema.parse(request.body ?? {});

    const existing = await requireWorkspaceEvent(context, workspaceId, eventId);
    const scheduledFor = input.scheduledFor
      ? new Date(input.scheduledFor)
      : existing.scheduledFor
        ? new Date(existing.scheduledFor.getTime() + 7 * 24 * 60 * 60 * 1000)
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const slug = await generateWorkspaceEventSlug(context.prisma, workspaceId, `${existing.title} copy`, scheduledFor);

    const duplicate = await context.prisma.broadcastEvent.create({
      data: {
        workspaceId,
        studioId: existing.studioId,
        createdById: user.id,
        duplicatedFromId: existing.id,
        thumbnailAssetId: existing.thumbnailAssetId,
        prerecordedAssetId: existing.prerecordedAssetId,
        countdownAssetId: existing.countdownAssetId,
        title: `${existing.title} copy`,
        slug,
        description: existing.description,
        status: scheduledFor ? "SCHEDULED" : "DRAFT",
        mode: existing.mode,
        privacy: existing.privacy,
        scheduledFor,
        expectedDurationMin: existing.expectedDurationMin,
        tags: asJson(Array.isArray(existing.tags) ? existing.tags : []),
        metadata: asJson(
          existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata) ? existing.metadata : {}
        ),
        destinations: {
          create: existing.destinations.map((mapping) => ({
            destination: {
              connect: {
                id: mapping.destinationId
              }
            },
            position: mapping.position,
            metadata: asJson(
              mapping.metadata && typeof mapping.metadata === "object" && !Array.isArray(mapping.metadata) ? mapping.metadata : {}
            )
          }))
        }
      },
      ...broadcastEventArgs
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "event.duplicated",
      targetType: "broadcast_event",
      targetId: duplicate.id,
      metadata: {
        sourceEventId: existing.id,
        scheduledFor: duplicate.scheduledFor
      }
    });

    await dispatchWebhookEvent(context, workspaceId, getEventWebhookName("created"), {
      eventId: duplicate.id,
      workspaceId,
      title: duplicate.title,
      status: duplicate.status
    });

    return {
      ok: true,
      event: serializeBroadcastEvent(duplicate)
    };
  });

  app.delete("/workspaces/:workspaceId/events/:eventId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, eventId } = eventParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");

    const event = await requireWorkspaceEvent(context, workspaceId, eventId);
    if (event.status === "LIVE") {
      throw new AppError("Live events must be completed or cancelled before deletion.", 409);
    }

    await context.prisma.broadcastEvent.delete({
      where: { id: event.id }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "event.deleted",
      targetType: "broadcast_event",
      targetId: event.id,
      metadata: {
        title: event.title
      }
    });

    await dispatchWebhookEvent(context, workspaceId, getEventWebhookName("deleted"), {
      eventId: event.id,
      workspaceId,
      title: event.title
    });

    return { ok: true };
  });
}

async function requireWorkspaceEvent(context: AppContext, workspaceId: string, eventId: string) {
  const event = await getBroadcastEvent(context, eventId);
  if (!event || event.workspaceId !== workspaceId) {
    throw new AppError("Event not found.", 404);
  }

  return event;
}
