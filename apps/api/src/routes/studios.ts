import type { FastifyInstance } from "fastify";

import { normalizeStudioStageSceneConfig } from "@openstream/shared";
import { StudioLayout, StudioParticipantState, StudioRole, StudioRunDestinationState, StudioStatus } from "@prisma/client";
import { z } from "zod";

import type { AppContext } from "../types/context.js";
import { requireCsrf, requireSessionUser } from "../lib/auth.js";
import { writeAuditLog } from "../lib/audit.js";
import { randomToken, sha256 } from "../lib/crypto.js";
import { ensureWorkspaceLimit } from "../lib/entitlements.js";
import { dispatchWebhookEvent } from "../lib/events.js";
import { AppError } from "../lib/http.js";
import { asJson } from "../lib/json.js";
import { requireWorkspacePermission } from "../lib/rbac.js";
import { buildStudioParticipantIdentity, buildStudioRoomName, issueStudioMediaToken, upsertStudioMemberParticipant } from "../lib/studio-media.js";
import { appendStudioRunEvent, ensureStudioRunForStatus, getCurrentStudioRun, serializeStudioRun } from "../lib/studio-runs.js";
import {
  assertParticipantStateTransition,
  assertStudioJoinCapacity,
  authenticateGuestParticipant,
  buildStudioInviteLink,
  createDefaultStudioScenes,
  getStudioSnapshot,
  issueGuestAccessToken,
  listWorkspaceStudios,
  serializeStudioSnapshot
} from "../lib/studios.js";
import { daysFromNow } from "../lib/time.js";

const workspaceParamsSchema = z.object({
  workspaceId: z.string().min(1)
});

const studioParamsSchema = workspaceParamsSchema.extend({
  studioId: z.string().min(1)
});

const sceneParamsSchema = studioParamsSchema.extend({
  sceneId: z.string().min(1)
});

const participantParamsSchema = studioParamsSchema.extend({
  participantId: z.string().min(1)
});

const runOutputParamsSchema = studioParamsSchema.extend({
  outputId: z.string().min(1)
});

const guestParticipantParamsSchema = z.object({
  participantId: z.string().min(1)
});

const guestTokenParamsSchema = z.object({
  token: z.string().min(12)
});

const studioSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(280).optional(),
  isReusable: z.boolean().default(true)
});

const sceneSchema = z.object({
  name: z.string().min(2).max(80),
  layout: z.nativeEnum(StudioLayout)
});

const sceneConfigSchema = z.object({
  config: z.unknown().optional(),
  layout: z.nativeEnum(StudioLayout).optional()
});

const statusSchema = z.object({
  status: z.nativeEnum(StudioStatus)
});

const studioInviteSchema = z.object({
  email: z.string().email().optional(),
  label: z.string().min(2).max(80).optional(),
  role: z.nativeEnum(StudioRole).default(StudioRole.GUEST)
});

const participantStateSchema = z.object({
  state: z.nativeEnum(StudioParticipantState),
  notes: z.string().max(240).optional().nullable()
});

const runOutputUpdateSchema = z.object({
  state: z.nativeEnum(StudioRunDestinationState),
  healthNote: z.string().max(240).optional().nullable(),
  lastError: z.string().max(240).optional().nullable(),
  retryCountDelta: z.number().int().min(0).max(10).optional()
});

const guestJoinSchema = z.object({
  displayName: z.string().min(2).max(80)
});

const guestReadySchema = z.object({
  isReady: z.boolean()
});

export async function registerStudioRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/workspaces/:workspaceId/studios", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = workspaceParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");

    return listWorkspaceStudios(context, workspaceId);
  });

  app.post("/workspaces/:workspaceId/studios", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = workspaceParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.create");
    const input = studioSchema.parse(request.body);

    const studio = await context.prisma.$transaction(async (tx) => {
      const createdStudio = await tx.studio.create({
        data: {
          workspaceId,
          createdById: user.id,
          name: input.name,
          description: input.description,
          isReusable: input.isReusable
        }
      });

      const scenes = [];
      for (const scene of createDefaultStudioScenes(user.id)) {
        scenes.push(
          await tx.studioScene.create({
            data: {
              studioId: createdStudio.id,
              createdById: user.id,
              name: scene.name,
              layout: scene.layout,
              position: scene.position,
              config: asJson(scene.config)
            }
          })
        );
      }

      return tx.studio.update({
        where: { id: createdStudio.id },
        data: {
          activeSceneId: scenes[0]?.id ?? null
        },
        include: {
          workspace: true,
          activeScene: true,
          scenes: {
            orderBy: { position: "asc" }
          },
          invites: {
            orderBy: { createdAt: "desc" }
          },
          participants: {
            orderBy: { createdAt: "asc" },
            include: {
              user: true,
              invite: true
            }
          }
        }
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.created",
      targetType: "studio",
      targetId: studio.id,
      metadata: {
        name: studio.name
      }
    });

    return {
      ok: true,
      snapshot: serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studio.id)))
    };
  });

  app.get("/workspaces/:workspaceId/studios/:studioId", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");

    const studio = await requireStudioForWorkspace(context, workspaceId, studioId);
    return serializeStudioSnapshot(studio);
  });

  app.get("/workspaces/:workspaceId/studios/:studioId/run", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    await requireStudioForWorkspace(context, workspaceId, studioId);

    return {
      currentRun: serializeStudioRun(await getCurrentStudioRun(context.prisma, studioId))
    };
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/run/outputs/:outputId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId, outputId } = runOutputParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    await requireStudioForWorkspace(context, workspaceId, studioId);
    const input = runOutputUpdateSchema.parse(request.body);

    const openRun = await getCurrentStudioRun(context.prisma, studioId);
    if (!openRun) {
      throw new AppError("There is no active studio run to update.", 409);
    }

    const currentOutput = openRun.destinations.find((destination) => destination.id === outputId);
    if (!currentOutput) {
      throw new AppError("Run output not found.", 404);
    }

    const nextRetryCount = currentOutput.retryCount + (input.retryCountDelta ?? 0);
    const nextHealthNote = input.healthNote === undefined ? defaultRunOutputHealthNote(input.state) : input.healthNote;
    const nextLastError =
      input.lastError !== undefined
        ? input.lastError
        : input.state === StudioRunDestinationState.FAILED
          ? currentOutput.lastError ?? "Operator flagged a delivery problem."
          : null;

    await context.prisma.$transaction(async (tx) => {
      await tx.studioRunDestination.update({
        where: {
          id: outputId
        },
        data: {
          state: input.state,
          healthNote: nextHealthNote,
          lastError: nextLastError,
          retryCount: nextRetryCount
        }
      });

      await appendStudioRunEvent(tx, {
        studioId,
        actorId: user.id,
        eventType: "output.state_changed",
        message: describeRunOutputEventMessage(currentOutput.name, input.state, input.retryCountDelta ?? 0),
        metadata: {
          outputId,
          retryCount: nextRetryCount,
          state: input.state
        }
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.output_updated",
      targetType: "studio_run_output",
      targetId: outputId,
      metadata: {
        retryCount: nextRetryCount,
        state: input.state
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "output_updated",
      outputId,
      retryCount: nextRetryCount,
      state: input.state
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/media-session", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    const membership = await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    await requireStudioForWorkspace(context, workspaceId, studioId);

    const participant = await upsertStudioMemberParticipant(context, {
      studioId,
      user,
      roleKey: membership.role.key
    });
    const roomName = buildStudioRoomName(studioId);
    const identity = buildStudioParticipantIdentity(participant.participantType, participant.id);
    const token = await issueStudioMediaToken(context, {
      roomName,
      identity,
      displayName: participant.displayName,
      metadata: {
        studioId,
        workspaceId,
        studioParticipantId: participant.id,
        participantType: participant.participantType,
        role: participant.role
      }
    });

    await context.studioRealtime.broadcastStudio(studioId);
    const snapshot = await requireStudioForWorkspace(context, workspaceId, studioId);

    return {
      ok: true,
      participant: {
        id: participant.id,
        displayName: participant.displayName,
        role: participant.role,
        state: participant.state
      },
      snapshot: serializeStudioSnapshot(snapshot),
      mediaSession: {
        serverUrl: context.config.LIVEKIT_WS_URL,
        roomName,
        token,
        identity
      }
    };
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/status", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = statusSchema.parse(request.body);

    const currentStudio = await requireStudioForWorkspace(context, workspaceId, studioId);

    if (input.status === StudioStatus.LIVE && !currentStudio.participants.some((participant) => participant.state === StudioParticipantState.ON_STAGE)) {
      throw new AppError("Move at least one participant on stage before going live.", 409);
    }

    await context.prisma.$transaction(async (tx) => {
      await tx.studio.update({
        where: { id: studioId },
        data: {
          status: input.status
        }
      });

      await ensureStudioRunForStatus(tx, {
        workspaceId,
        studioId,
        status: input.status,
        actorId: user.id
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.status_changed",
      targetType: "studio",
      targetId: studioId,
      metadata: {
        status: input.status
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "status_changed",
      status: input.status
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/scenes", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = sceneSchema.parse(request.body);

    const studio = await requireStudioForWorkspace(context, workspaceId, studioId);
    const position = studio.scenes.at(-1)?.position ?? -1;

    const scene = await context.prisma.studioScene.create({
      data: {
        studioId,
        createdById: user.id,
        name: input.name,
        layout: input.layout,
        position: position + 1,
        config: asJson({})
      }
    });

    if (!studio.activeSceneId) {
      await context.prisma.studio.update({
        where: { id: studioId },
        data: { activeSceneId: scene.id }
      });
    }

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.scene_created",
      targetType: "studio_scene",
      targetId: scene.id,
      metadata: {
        layout: scene.layout,
        name: scene.name
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "scene_created",
      sceneId: scene.id
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/activate", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId, sceneId } = sceneParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");

    const scene = await requireStudioScene(context, workspaceId, studioId, sceneId);

    await context.prisma.$transaction(async (tx) => {
      await tx.studio.update({
        where: { id: studioId },
        data: {
          activeSceneId: sceneId
        }
      });

      await appendStudioRunEvent(tx, {
        studioId,
        actorId: user.id,
        sceneId,
        eventType: "scene.activated",
        message: `Took ${scene.name} live.`,
        metadata: {
          layout: scene.layout
        }
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.scene_activated",
      targetType: "studio_scene",
      targetId: sceneId
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "scene_activated",
      sceneId
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/duplicate", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId, sceneId } = sceneParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");

    const [studio, scene] = await Promise.all([
      requireStudioForWorkspace(context, workspaceId, studioId),
      requireStudioScene(context, workspaceId, studioId, sceneId)
    ]);

    const duplicated = await context.prisma.studioScene.create({
      data: {
        studioId,
        createdById: user.id,
        name: `${scene.name} Copy`,
        layout: scene.layout,
        position: (studio.scenes.at(-1)?.position ?? -1) + 1,
        config: asJson(scene.config)
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.scene_duplicated",
      targetType: "studio_scene",
      targetId: duplicated.id,
      metadata: {
        sourceSceneId: scene.id
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "scene_duplicated",
      sceneId: duplicated.id
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/config", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId, sceneId } = sceneParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = sceneConfigSchema.parse(request.body);

    const scene = await requireStudioScene(context, workspaceId, studioId, sceneId);
    const nextLayout = input.layout ?? scene.layout;
    const normalizedConfig = normalizeStudioStageSceneConfig(nextLayout, input.config ?? scene.config);

    await context.prisma.studioScene.update({
      where: { id: sceneId },
      data: {
        layout: nextLayout,
        config: asJson(normalizedConfig)
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.scene_updated",
      targetType: "studio_scene",
      targetId: sceneId,
      metadata: {
        layout: nextLayout
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "scene_updated",
      sceneId
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/invites", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId } = studioParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = studioInviteSchema.parse(request.body);

    await requireStudioForWorkspace(context, workspaceId, studioId);

    const token = randomToken(24);
    const invite = await context.prisma.studioInvite.create({
      data: {
        studioId,
        createdById: user.id,
        email: input.email?.toLowerCase(),
        label: input.label,
        role: input.role,
        tokenHash: sha256(token),
        expiresAt: daysFromNow(7)
      }
    });

    const inviteUrl = buildStudioInviteLink(context.config.APP_URL, token);

    if (input.email) {
      await context.queues.enqueueEmail({
        to: input.email,
        subject: "You were invited to an OpenStream studio",
        text: `Join the studio using this link: ${inviteUrl}`,
        html: `<p>You were invited to an OpenStream studio.</p><p><a href="${inviteUrl}">${inviteUrl}</a></p>`
      });
    }

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.invite_created",
      targetType: "studio_invite",
      targetId: invite.id,
      metadata: {
        role: invite.role,
        email: invite.email,
        label: invite.label
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "studio.updated", {
      studioId,
      action: "invite_created",
      inviteId: invite.id
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return {
      ok: true,
      invite: {
        id: invite.id,
        role: invite.role,
        email: invite.email,
        label: invite.label,
        expiresAt: invite.expiresAt,
        revokedAt: invite.revokedAt
      },
      inviteUrl
    };
  });

  app.post("/workspaces/:workspaceId/studios/:studioId/participants/:participantId/state", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId, studioId, participantId } = participantParamsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "studio.manage");
    const input = participantStateSchema.parse(request.body);

    const studio = await requireStudioForWorkspace(context, workspaceId, studioId);
    assertParticipantStateTransition(studio.participants, participantId, input.state);

    const participant = studio.participants.find((entry) => entry.id === participantId);

    await context.prisma.$transaction(async (tx) => {
      await tx.studioParticipant.update({
        where: { id: participantId },
        data: {
          state: input.state,
          notes: input.notes ?? null,
          leftAt: input.state === StudioParticipantState.LEFT ? new Date() : null,
          isReady: input.state === StudioParticipantState.LEFT || input.state === StudioParticipantState.REMOVED ? false : undefined,
          lastSeenAt: new Date()
        }
      });

      await appendStudioRunEvent(tx, {
        studioId,
        actorId: user.id,
        participantId,
        eventType: "participant.state_changed",
        message: participant ? `${participant.displayName} moved to ${humanizeStudioValue(input.state)}.` : `Participant moved to ${humanizeStudioValue(input.state)}.`,
        metadata: {
          state: input.state
        }
      });
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "studio.participant_state_changed",
      targetType: "studio_participant",
      targetId: participantId,
      metadata: {
        state: input.state
      }
    });

    await dispatchWebhookEvent(context, workspaceId, input.state === StudioParticipantState.LEFT ? "guest.left" : "studio.updated", {
      studioId,
      participantId,
      state: input.state
    });
    await context.studioRealtime.broadcastStudio(studioId);

    return serializeStudioSnapshot((await requireStudioForWorkspace(context, workspaceId, studioId)));
  });

  app.get("/guest-invites/:token", async (request) => {
    const { token } = guestTokenParamsSchema.parse(request.params);
    const invite = await context.prisma.studioInvite.findUnique({
      where: {
        tokenHash: sha256(token)
      },
      include: {
        studio: {
          include: {
            workspace: true
          }
        }
      }
    });

    if (!invite || invite.revokedAt || invite.expiresAt < new Date()) {
      throw new AppError("This guest link is invalid or expired.", 404);
    }

    return {
      studio: {
        id: invite.studio.id,
        name: invite.studio.name,
        description: invite.studio.description,
        status: invite.studio.status
      },
      workspace: {
        id: invite.studio.workspace.id,
        name: invite.studio.workspace.name
      },
      invite: {
        label: invite.label,
        role: invite.role,
        expiresAt: invite.expiresAt
      }
    };
  });

  app.post("/guest-invites/:token/join", async (request) => {
    const { token } = guestTokenParamsSchema.parse(request.params);
    const input = guestJoinSchema.parse(request.body);

    const invite = await context.prisma.studioInvite.findUnique({
      where: {
        tokenHash: sha256(token)
      },
      include: {
        studio: {
          include: {
            workspace: true,
            participants: true
          }
        }
      }
    });

    if (!invite || invite.revokedAt || invite.expiresAt < new Date()) {
      throw new AppError("This guest link is invalid or expired.", 404);
    }

    const existingParticipant = await context.prisma.studioParticipant.findFirst({
      where: {
        inviteId: invite.id
      },
      orderBy: {
        updatedAt: "desc"
      }
    });

    const activeGuestCount = invite.studio.participants.filter(
      (participant) => participant.participantType === "GUEST" && participant.state !== StudioParticipantState.LEFT
    ).length;
    const nextGuestCount =
      existingParticipant && existingParticipant.state !== StudioParticipantState.LEFT ? activeGuestCount : activeGuestCount + 1;

    await ensureWorkspaceLimit(context, invite.studio.workspaceId, "studio.guests.max", nextGuestCount);
    assertStudioJoinCapacity(invite.studio.participants);

    const { token: guestAccessToken, tokenHash } = issueGuestAccessToken();
    const participant =
      existingParticipant
        ? await context.prisma.studioParticipant.update({
            where: { id: existingParticipant.id },
            data: {
              displayName: input.displayName,
              accessTokenHash: tokenHash,
              isReady: false,
              leftAt: null,
              lastSeenAt: new Date(),
              joinedAt:
                existingParticipant.state === StudioParticipantState.LEFT || existingParticipant.state === StudioParticipantState.REMOVED
                  ? new Date()
                  : existingParticipant.joinedAt,
              state:
                existingParticipant.state === StudioParticipantState.LEFT || existingParticipant.state === StudioParticipantState.REMOVED
                  ? StudioParticipantState.GREENROOM
                  : existingParticipant.state
            }
          })
        : await context.prisma.studioParticipant.create({
            data: {
              studioId: invite.studioId,
              inviteId: invite.id,
              displayName: input.displayName,
              accessTokenHash: tokenHash,
              participantType: "GUEST",
              role: invite.role,
              state: StudioParticipantState.GREENROOM,
              lastSeenAt: new Date()
            }
          });

    await writeAuditLog(context, {
      workspaceId: invite.studio.workspaceId,
      action: "studio.guest_joined",
      targetType: "studio_participant",
      targetId: participant.id,
      metadata: {
        displayName: participant.displayName,
        studioId: invite.studioId
      }
    });

    await dispatchWebhookEvent(context, invite.studio.workspaceId, "guest.joined", {
      studioId: invite.studioId,
      participantId: participant.id,
      displayName: participant.displayName
    });
    await appendStudioRunEvent(context.prisma, {
      studioId: invite.studioId,
      participantId: participant.id,
      eventType: "guest.joined",
      message: `${participant.displayName} joined the greenroom.`,
      metadata: {
        role: participant.role
      }
    });

    await context.studioRealtime.broadcastStudio(invite.studioId);

    return {
      ok: true,
      participant: {
        id: participant.id,
        displayName: participant.displayName,
        state: participant.state,
        role: participant.role
      },
      guestAccessToken
    };
  });

  app.get("/guest-participants/:participantId", async (request) => {
    const { participantId } = guestParticipantParamsSchema.parse(request.params);
    const accessToken = readGuestToken(request);
    const participant = await authenticateGuestParticipant(context, participantId, accessToken);
    const studio = await getStudioSnapshot(context, participant.studioId);

    if (!studio) {
      throw new AppError("Studio not found.", 404);
    }

    return {
      participantId,
      snapshot: serializeStudioSnapshot(studio)
    };
  });

  app.get("/guest-participants/:participantId/media-session", async (request) => {
    const { participantId } = guestParticipantParamsSchema.parse(request.params);
    const accessToken = readGuestToken(request);
    const participant = await authenticateGuestParticipant(context, participantId, accessToken);
    const studio = await getStudioSnapshot(context, participant.studioId);

    if (!studio) {
      throw new AppError("Studio not found.", 404);
    }

    await context.prisma.studioParticipant.update({
      where: { id: participant.id },
      data: {
        lastSeenAt: new Date()
      }
    });

    const roomName = buildStudioRoomName(participant.studioId);
    const identity = buildStudioParticipantIdentity(participant.participantType, participant.id);
    const token = await issueStudioMediaToken(context, {
      roomName,
      identity,
      displayName: participant.displayName,
      metadata: {
        studioId: participant.studioId,
        workspaceId: studio.workspaceId,
        studioParticipantId: participant.id,
        participantType: participant.participantType,
        role: participant.role
      }
    });

    return {
      participant: {
        id: participant.id,
        displayName: participant.displayName,
        role: participant.role,
        state: participant.state
      },
      snapshot: serializeStudioSnapshot(studio),
      mediaSession: {
        serverUrl: context.config.LIVEKIT_WS_URL,
        roomName,
        token,
        identity
      }
    };
  });

  app.post("/guest-participants/:participantId/ready", async (request) => {
    const { participantId } = guestParticipantParamsSchema.parse(request.params);
    const accessToken = readGuestToken(request);
    const input = guestReadySchema.parse(request.body);
    const participant = await authenticateGuestParticipant(context, participantId, accessToken);

    await context.prisma.$transaction(async (tx) => {
      await tx.studioParticipant.update({
        where: { id: participant.id },
        data: {
          isReady: input.isReady,
          lastSeenAt: new Date()
        }
      });

      await appendStudioRunEvent(tx, {
        studioId: participant.studioId,
        participantId: participant.id,
        eventType: "guest.ready_changed",
        message: input.isReady ? `${participant.displayName} marked ready.` : `${participant.displayName} needs more setup.`,
        metadata: {
          isReady: input.isReady
        }
      });
    });

    await context.studioRealtime.broadcastStudio(participant.studioId);
    const studio = await getStudioSnapshot(context, participant.studioId);

    if (!studio) {
      throw new AppError("Studio not found.", 404);
    }

    return {
      participantId,
      snapshot: serializeStudioSnapshot(studio)
    };
  });

  app.post("/guest-participants/:participantId/leave", async (request) => {
    const { participantId } = guestParticipantParamsSchema.parse(request.params);
    const accessToken = readGuestToken(request);
    const participant = await authenticateGuestParticipant(context, participantId, accessToken);

    await context.prisma.$transaction(async (tx) => {
      await tx.studioParticipant.update({
        where: { id: participant.id },
        data: {
          state: StudioParticipantState.LEFT,
          leftAt: new Date(),
          isReady: false,
          lastSeenAt: new Date()
        }
      });

      await appendStudioRunEvent(tx, {
        studioId: participant.studioId,
        participantId: participant.id,
        eventType: "guest.left",
        message: `${participant.displayName} left the studio.`
      });
    });

    const studio = await context.prisma.studio.findUnique({
      where: { id: participant.studioId }
    });

    if (studio) {
      await writeAuditLog(context, {
        workspaceId: studio.workspaceId,
        action: "studio.guest_left",
        targetType: "studio_participant",
        targetId: participant.id,
        metadata: {
          studioId: studio.id
        }
      });

      await dispatchWebhookEvent(context, studio.workspaceId, "guest.left", {
        studioId: studio.id,
        participantId: participant.id
      });
    }

    await context.studioRealtime.broadcastStudio(participant.studioId);

    return { ok: true };
  });
}

async function requireStudioForWorkspace(context: AppContext, workspaceId: string, studioId: string) {
  const studio = await getStudioSnapshot(context, studioId);

  if (!studio || studio.workspaceId !== workspaceId) {
    throw new AppError("Studio not found.", 404);
  }

  return studio;
}

async function requireStudioScene(context: AppContext, workspaceId: string, studioId: string, sceneId: string) {
  const studio = await requireStudioForWorkspace(context, workspaceId, studioId);
  const scene = studio.scenes.find((item) => item.id === sceneId);

  if (!scene) {
    throw new AppError("Scene not found.", 404);
  }

  return scene;
}

function humanizeStudioValue(value: string) {
  return value.toLowerCase().replaceAll("_", " ");
}

function defaultRunOutputHealthNote(state: StudioRunDestinationState) {
  if (state === StudioRunDestinationState.LIVE) {
    return "Streaming cleanly.";
  }

  if (state === StudioRunDestinationState.STANDBY) {
    return "Standing by for live egress.";
  }

  if (state === StudioRunDestinationState.ENDED) {
    return "Output ended.";
  }

  if (state === StudioRunDestinationState.FAILED) {
    return "Attention required.";
  }

  return "Ready for rehearsal.";
}

function describeRunOutputEventMessage(name: string, state: StudioRunDestinationState, retryCountDelta: number) {
  if (retryCountDelta > 0 && state !== StudioRunDestinationState.FAILED) {
    return `${name} retried and moved to ${humanizeStudioValue(state)}.`;
  }

  if (state === StudioRunDestinationState.LIVE) {
    return `${name} is now live.`;
  }

  if (state === StudioRunDestinationState.FAILED) {
    return `${name} reported a delivery failure.`;
  }

  if (state === StudioRunDestinationState.ENDED) {
    return `${name} ended.`;
  }

  return `${name} moved to ${humanizeStudioValue(state)}.`;
}

function readGuestToken(request: { headers: Record<string, unknown> }) {
  const token = request.headers["x-guest-token"];

  if (typeof token !== "string" || token.length < 12) {
    throw new AppError("Guest access is invalid or expired.", 401);
  }

  return token;
}
