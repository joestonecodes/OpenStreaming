import type { FastifyInstance } from "fastify";

import { DestinationProvider } from "@prisma/client";
import { z } from "zod";

import type { AppContext } from "../types/context.js";
import { requireCsrf, requireSessionUser } from "../lib/auth.js";
import { writeAuditLog } from "../lib/audit.js";
import { testRtmpConnection, validateRtmpUrl } from "../lib/destinations.js";
import { encrypt, randomToken } from "../lib/crypto.js";
import { ensureWorkspaceLimit, getWorkspaceEntitlements } from "../lib/entitlements.js";
import { dispatchWebhookEvent } from "../lib/events.js";
import { AppError } from "../lib/http.js";
import { asJson } from "../lib/json.js";
import { requireWorkspacePermission } from "../lib/rbac.js";

const paramsSchema = z.object({
  workspaceId: z.string().min(1)
});

const uploadRequestSchema = z.object({
  name: z.string().min(1).max(160),
  kind: z.string().min(1).max(80),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive()
});

const destinationSchema = z.object({
  name: z.string().min(2).max(120),
  rtmpUrl: z.string().min(1),
  streamKey: z.string().min(4).max(512),
  retryPolicy: z
    .object({
      maxAttempts: z.number().int().min(1).max(10),
      backoffMs: z.number().int().min(100).max(30000)
    })
    .default({ maxAttempts: 3, backoffMs: 1500 })
});

const destinationTestSchema = z.object({
  rtmpUrl: z.string().min(1)
});

const destinationPatchSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  rtmpUrl: z.string().min(1).optional(),
  streamKey: z.string().min(4).max(512).optional(),
  retryPolicy: z
    .object({
      maxAttempts: z.number().int().min(1).max(10),
      backoffMs: z.number().int().min(100).max(30000)
    })
    .optional()
});

export async function registerResourceRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/workspaces/:workspaceId/assets", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "assets.view");

    return context.prisma.asset.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/workspaces/:workspaceId/assets/request-upload", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "assets.manage");
    const input = uploadRequestSchema.parse(request.body);

    const aggregate = await context.prisma.asset.aggregate({
      where: { workspaceId, deletedAt: null },
      _sum: { sizeBytes: true }
    });
    const nextBytes = (aggregate._sum.sizeBytes ?? 0) + input.sizeBytes;
    const nextGb = Math.ceil(nextBytes / 1024 / 1024 / 1024);
    const entitlements = await getWorkspaceEntitlements(context, workspaceId);
    const assetLimit = entitlements["assets.maxGb"];

    if (!assetLimit.enabled || (assetLimit.limit !== null && nextGb > assetLimit.limit)) {
      throw new AppError("Asset storage limit reached for this workspace.", 403);
    }

    const objectKey = `${workspaceId}/${Date.now()}-${randomToken(10)}-${input.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const asset = await context.prisma.asset.create({
      data: {
        workspaceId,
        uploadedById: user.id,
        name: input.name,
        objectKey,
        kind: input.kind,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        status: "pending"
      }
    });

    const uploadUrl = await context.storage.getUploadUrl(objectKey, input.contentType);

    return {
      ok: true,
      asset,
      uploadUrl
    };
  });

  app.post("/workspaces/:workspaceId/assets/:assetId/complete", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const params = z.object({ workspaceId: z.string(), assetId: z.string() }).parse(request.params);
    await requireWorkspacePermission(context, user.id, params.workspaceId, "assets.manage");

    const asset = await context.prisma.asset.findFirst({
      where: { id: params.assetId, workspaceId: params.workspaceId, deletedAt: null }
    });

    if (!asset) {
      throw new AppError("Asset not found.", 404);
    }

    const exists = await context.storage.exists(asset.objectKey);

    if (!exists) {
      throw new AppError("Uploaded object was not found in storage.", 400);
    }

    const updated = await context.prisma.asset.update({
      where: { id: asset.id },
      data: { status: "ready" }
    });

    await writeAuditLog(context, {
      workspaceId: params.workspaceId,
      actorId: user.id,
      action: "asset.uploaded",
      targetType: "asset",
      targetId: asset.id,
      metadata: { name: asset.name }
    });

    return { ok: true, asset: updated };
  });

  app.get("/workspaces/:workspaceId/assets/:assetId/download", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const params = z.object({ workspaceId: z.string(), assetId: z.string() }).parse(request.params);
    await requireWorkspacePermission(context, user.id, params.workspaceId, "assets.view");

    const asset = await context.prisma.asset.findFirst({
      where: { id: params.assetId, workspaceId: params.workspaceId, deletedAt: null }
    });

    if (!asset) {
      throw new AppError("Asset not found.", 404);
    }

    return {
      ok: true,
      url: await context.storage.getDownloadUrl(asset.objectKey)
    };
  });

  app.delete("/workspaces/:workspaceId/assets/:assetId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const params = z.object({ workspaceId: z.string(), assetId: z.string() }).parse(request.params);
    await requireWorkspacePermission(context, user.id, params.workspaceId, "assets.manage");

    const asset = await context.prisma.asset.findFirst({
      where: { id: params.assetId, workspaceId: params.workspaceId, deletedAt: null }
    });

    if (!asset) {
      throw new AppError("Asset not found.", 404);
    }

    await Promise.all([
      context.prisma.asset.update({
        where: { id: asset.id },
        data: { deletedAt: new Date() }
      }),
      context.storage.deleteObject(asset.objectKey)
    ]);

    await writeAuditLog(context, {
      workspaceId: params.workspaceId,
      actorId: user.id,
      action: "asset.deleted",
      targetType: "asset",
      targetId: asset.id,
      metadata: { name: asset.name }
    });

    return { ok: true };
  });

  app.get("/workspaces/:workspaceId/destinations", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");

    return context.prisma.destination.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/workspaces/:workspaceId/destinations/test", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "destinations.test");
    const input = destinationTestSchema.parse(request.body);

    const url = validateRtmpUrl(input.rtmpUrl);
    const result = await testRtmpConnection(context.config, url.toString());
    return {
      ok: true,
      result
    };
  });

  app.post("/workspaces/:workspaceId/destinations", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "destinations.manage");
    const input = destinationSchema.parse(request.body);
    const validatedUrl = validateRtmpUrl(input.rtmpUrl);

    const count = await context.prisma.destination.count({ where: { workspaceId } });
    await ensureWorkspaceLimit(context, workspaceId, "destinations.max", count + 1);

    const destination = await context.prisma.destination.create({
      data: {
        workspaceId,
        createdById: user.id,
        provider: DestinationProvider.CUSTOM_RTMP,
        name: input.name,
        rtmpUrl: validatedUrl.toString(),
        streamKeyEncrypted: encrypt(context.config.TOKEN_ENCRYPTION_KEY, input.streamKey),
        retryPolicy: asJson(input.retryPolicy)
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "destination.created",
      targetType: "destination",
      targetId: destination.id,
      metadata: { name: destination.name, provider: destination.provider }
    });

    await dispatchWebhookEvent(context, workspaceId, "destination.created", {
      destinationId: destination.id,
      workspaceId,
      name: destination.name
    });

    return { ok: true, destination };
  });

  app.patch("/workspaces/:workspaceId/destinations/:destinationId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const params = z.object({ workspaceId: z.string(), destinationId: z.string() }).parse(request.params);
    await requireWorkspacePermission(context, user.id, params.workspaceId, "destinations.manage");
    const input = destinationPatchSchema.parse(request.body);

    const existing = await context.prisma.destination.findFirst({
      where: { id: params.destinationId, workspaceId: params.workspaceId }
    });

    if (!existing) {
      throw new AppError("Destination not found.", 404);
    }

    const updated = await context.prisma.destination.update({
      where: { id: existing.id },
      data: {
        name: input.name ?? existing.name,
        rtmpUrl: input.rtmpUrl ? validateRtmpUrl(input.rtmpUrl).toString() : existing.rtmpUrl,
        streamKeyEncrypted: input.streamKey
          ? encrypt(context.config.TOKEN_ENCRYPTION_KEY, input.streamKey)
          : existing.streamKeyEncrypted,
        retryPolicy: asJson(input.retryPolicy ?? existing.retryPolicy ?? { maxAttempts: 3, backoffMs: 1500 })
      }
    });

    await writeAuditLog(context, {
      workspaceId: params.workspaceId,
      actorId: user.id,
      action: "destination.updated",
      targetType: "destination",
      targetId: updated.id
    });

    return { ok: true, destination: updated };
  });

  app.delete("/workspaces/:workspaceId/destinations/:destinationId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const params = z.object({ workspaceId: z.string(), destinationId: z.string() }).parse(request.params);
    await requireWorkspacePermission(context, user.id, params.workspaceId, "destinations.manage");

    const destination = await context.prisma.destination.findFirst({
      where: { id: params.destinationId, workspaceId: params.workspaceId }
    });

    if (!destination) {
      throw new AppError("Destination not found.", 404);
    }

    await context.prisma.destination.delete({
      where: { id: destination.id }
    });

    await writeAuditLog(context, {
      workspaceId: params.workspaceId,
      actorId: user.id,
      action: "destination.deleted",
      targetType: "destination",
      targetId: destination.id,
      metadata: { name: destination.name }
    });

    await dispatchWebhookEvent(context, params.workspaceId, "destination.deleted", {
      destinationId: destination.id,
      workspaceId: params.workspaceId
    });

    return { ok: true };
  });
}
