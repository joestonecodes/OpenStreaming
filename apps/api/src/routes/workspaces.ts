import type { FastifyInstance } from "fastify";

import { entitlementFeatures, permissions, webhookEvents } from "@openstream/shared";
import { CredentialType, InvitationType } from "@prisma/client";
import { z } from "zod";

import type { AppContext } from "../types/context.js";
import { requireCsrf, requireSessionUser } from "../lib/auth.js";
import { writeAuditLog } from "../lib/audit.js";
import { encrypt, randomToken, sha256 } from "../lib/crypto.js";
import { ensureWorkspaceLimit, getWorkspaceEntitlements } from "../lib/entitlements.js";
import { dispatchWebhookEvent } from "../lib/events.js";
import { AppError } from "../lib/http.js";
import { asJson } from "../lib/json.js";
import { requireWorkspacePermission, serializeRolePermissions } from "../lib/rbac.js";
import { daysFromNow } from "../lib/time.js";
import { createWorkspaceWithOwner } from "../lib/workspaces.js";

const workspaceSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(240).optional()
});

const inviteSchema = z.object({
  email: z.string().email().optional(),
  inviteType: z.nativeEnum(InvitationType),
  roleId: z.string().min(1)
});

const roleSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(2).max(80),
  description: z.string().min(2).max(180),
  permissions: z.array(z.enum(permissions)).min(1)
});

const memberRoleSchema = z.object({
  roleId: z.string().min(1)
});

const acceptInviteSchema = z.object({
  token: z.string().min(12)
});

const entitlementSchema = z.object({
  featureKey: z.enum(entitlementFeatures),
  enabled: z.boolean(),
  limitValue: z.number().int().positive().nullable()
});

const apiKeySchema = z.object({
  name: z.string().min(2).max(80),
  scopes: z.array(z.string().min(1)).min(1),
  expiresAt: z.string().datetime().optional()
});

const webhookSchema = z.object({
  name: z.string().min(2).max(80),
  url: z.string().url(),
  events: z.array(z.enum(webhookEvents)).min(1)
});

const paramsSchema = z.object({
  workspaceId: z.string().min(1)
});

function sanitizeRole(role: { id: string; key: string; name: string; description: string; permissions: unknown; isSystem: boolean }) {
  return {
    id: role.id,
    key: role.key,
    name: role.name,
    description: role.description,
    isSystem: role.isSystem,
    permissions: serializeRolePermissions(role.permissions)
  };
}

export async function registerWorkspaceRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/workspaces", async (request) => {
    const { user } = await requireSessionUser(context, request);

    const memberships = await context.prisma.membership.findMany({
      where: {
        userId: user.id,
        status: "ACTIVE"
      },
      include: {
        workspace: true,
        role: true
      },
      orderBy: { createdAt: "asc" }
    });

    return memberships.map((membership) => ({
      membershipId: membership.id,
      workspace: {
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        description: membership.workspace.description,
        tier: membership.workspace.tier
      },
      role: sanitizeRole(membership.role)
    }));
  });

  app.post("/workspaces", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const input = workspaceSchema.parse(request.body);

    const workspace = await createWorkspaceWithOwner(context.prisma, {
      name: input.name,
      ownerUserId: user.id,
      tier: context.config.ENTITLEMENT_DEFAULT_TIER
    });

    await context.prisma.workspace.update({
      where: { id: workspace.id },
      data: { description: input.description }
    });

    await writeAuditLog(context, {
      workspaceId: workspace.id,
      actorId: user.id,
      action: "workspace.created",
      targetType: "workspace",
      targetId: workspace.id
    });

    return { ok: true, workspace };
  });

  app.get("/workspaces/:workspaceId", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");

    const workspace = await context.prisma.workspace.findUnique({
      where: { id: workspaceId }
    });

    if (!workspace) {
      throw new AppError("Workspace not found.", 404);
    }

    return workspace;
  });

  app.patch("/workspaces/:workspaceId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.manage");
    const input = workspaceSchema.parse(request.body);

    const workspace = await context.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        name: input.name,
        description: input.description
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "workspace.updated",
      targetType: "workspace",
      targetId: workspaceId
    });

    return { ok: true, workspace };
  });

  app.get("/workspaces/:workspaceId/members", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "members.manage");

    const members = await context.prisma.membership.findMany({
      where: { workspaceId },
      include: {
        user: true,
        role: true
      },
      orderBy: { createdAt: "asc" }
    });

    return members.map((member) => ({
      id: member.id,
      status: member.status,
      createdAt: member.createdAt,
      user: {
        id: member.user.id,
        email: member.user.email,
        name: member.user.name
      },
      role: sanitizeRole(member.role)
    }));
  });

  app.get("/workspaces/:workspaceId/roles", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "members.manage");

    const roles = await context.prisma.role.findMany({
      where: { workspaceId },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }]
    });

    return roles.map(sanitizeRole);
  });

  app.post("/workspaces/:workspaceId/roles", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "roles.manage");
    const input = roleSchema.parse(request.body);

    const entitlements = await getWorkspaceEntitlements(context, workspaceId);

    if (!entitlements["customRoles.enabled"].enabled) {
      throw new AppError("Custom roles are disabled for this workspace tier.", 403);
    }

    const existing = await context.prisma.role.findFirst({
      where: {
        workspaceId,
        OR: [{ key: input.key }, { name: input.name }]
      }
    });

    if (existing) {
      throw new AppError("A role with that key or name already exists.", 409);
    }

    const role = await context.prisma.role.create({
      data: {
        workspaceId,
        key: input.key,
        name: input.name,
        description: input.description,
        permissions: asJson(input.permissions)
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "role.created",
      targetType: "role",
      targetId: role.id,
      metadata: { key: role.key }
    });

    return { ok: true, role: sanitizeRole(role) };
  });

  app.post("/workspaces/:workspaceId/members/:membershipId/role", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    const routeParams = z.object({ membershipId: z.string().min(1) }).parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "members.manage");
    const input = memberRoleSchema.parse(request.body);

    const [membership, role] = await Promise.all([
      context.prisma.membership.findFirst({
        where: { id: routeParams.membershipId, workspaceId },
        include: { role: true, user: true }
      }),
      context.prisma.role.findFirst({
        where: { id: input.roleId, workspaceId }
      })
    ]);

    if (!membership || !role) {
      throw new AppError("Membership or role not found.", 404);
    }

    const updated = await context.prisma.membership.update({
      where: { id: membership.id },
      data: { roleId: role.id },
      include: { role: true, user: true }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "member.role_changed",
      targetType: "membership",
      targetId: membership.id,
      metadata: {
        previousRole: membership.role.key,
        nextRole: role.key,
        memberEmail: membership.user.email
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "member.role_changed", {
      membershipId: membership.id,
      workspaceId,
      userId: membership.user.id,
      roleKey: role.key
    });

    return {
      ok: true,
      membership: {
        id: updated.id,
        user: {
          id: updated.user.id,
          name: updated.user.name,
          email: updated.user.email
        },
        role: sanitizeRole(updated.role)
      }
    };
  });

  app.get("/workspaces/:workspaceId/invitations", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "members.manage");

    return context.prisma.invitation.findMany({
      where: { workspaceId },
      include: { role: true },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/workspaces/:workspaceId/invitations", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "members.manage");
    const input = inviteSchema.parse(request.body);

    if (input.inviteType === InvitationType.EMAIL && !input.email) {
      throw new AppError("Email is required for email invitations.", 400);
    }

    const role = await context.prisma.role.findFirst({
      where: { id: input.roleId, workspaceId }
    });

    if (!role) {
      throw new AppError("Role not found.", 404);
    }

    const memberCount = await context.prisma.membership.count({
      where: { workspaceId, status: "ACTIVE" }
    });
    await ensureWorkspaceLimit(context, workspaceId, "members.max", memberCount + 1);

    const token = randomToken(24);
    const invitation = await context.prisma.invitation.create({
      data: {
        workspaceId,
        roleId: role.id,
        invitedById: user.id,
        email: input.email?.toLowerCase(),
        inviteType: input.inviteType,
        tokenHash: sha256(token),
        expiresAt: daysFromNow(7)
      }
    });

    const inviteUrl = `${context.config.APP_URL}/accept-invite?token=${token}`;

    if (input.email) {
      await context.queues.enqueueEmail({
        to: input.email,
        subject: "You were invited to OpenStream",
        text: `Join the workspace using this link: ${inviteUrl}`,
        html: `<p>You were invited to an OpenStream workspace.</p><p><a href="${inviteUrl}">${inviteUrl}</a></p>`
      });
    }

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "workspace.invited",
      targetType: "invitation",
      targetId: invitation.id,
      metadata: {
        email: invitation.email,
        inviteType: invitation.inviteType,
        roleKey: role.key
      }
    });

    await dispatchWebhookEvent(context, workspaceId, "workspace.invited", {
      invitationId: invitation.id,
      workspaceId,
      email: invitation.email,
      roleKey: role.key
    });

    return {
      ok: true,
      invitation,
      inviteUrl
    };
  });

  app.post("/invitations/accept", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const input = acceptInviteSchema.parse(request.body);
    const invitation = await context.prisma.invitation.findUnique({
      where: { tokenHash: sha256(input.token) },
      include: {
        role: true,
        workspace: true
      }
    });

    if (!invitation || invitation.status !== "PENDING" || invitation.expiresAt < new Date()) {
      throw new AppError("Invitation is invalid or expired.", 400);
    }

    if (invitation.email && invitation.email !== user.email.toLowerCase()) {
      throw new AppError("This invitation belongs to a different email address.", 403);
    }

    const existing = await context.prisma.membership.findUnique({
      where: {
        userId_workspaceId: {
          userId: user.id,
          workspaceId: invitation.workspaceId
        }
      }
    });

    if (!existing) {
      await context.prisma.membership.create({
        data: {
          userId: user.id,
          workspaceId: invitation.workspaceId,
          roleId: invitation.roleId
        }
      });
    }

    await context.prisma.invitation.update({
      where: { id: invitation.id },
      data: {
        status: "ACCEPTED",
        acceptedAt: new Date()
      }
    });

    await writeAuditLog(context, {
      workspaceId: invitation.workspaceId,
      actorId: user.id,
      action: "workspace.invite_accepted",
      targetType: "invitation",
      targetId: invitation.id
    });

    return {
      ok: true,
      workspace: {
        id: invitation.workspace.id,
        name: invitation.workspace.name,
        slug: invitation.workspace.slug
      }
    };
  });

  app.get("/workspaces/:workspaceId/audit", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "audit.view");

    return context.prisma.auditLog.findMany({
      where: { workspaceId },
      include: { actor: true },
      orderBy: { createdAt: "desc" },
      take: 100
    });
  });

  app.get("/workspaces/:workspaceId/entitlements", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "workspace.view");
    return getWorkspaceEntitlements(context, workspaceId);
  });

  app.patch("/workspaces/:workspaceId/entitlements", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "billing.manage");
    const input = entitlementSchema.parse(request.body);

    const grant = await context.prisma.entitlementGrant.upsert({
      where: {
        workspaceId_featureKey: {
          workspaceId,
          featureKey: input.featureKey
        }
      },
      update: {
        enabled: input.enabled,
        limitValue: input.limitValue
      },
      create: {
        workspaceId,
        featureKey: input.featureKey,
        enabled: input.enabled,
        limitValue: input.limitValue,
        source: "manual"
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "entitlement.updated",
      targetType: "entitlement",
      targetId: grant.id,
      metadata: input
    });

    return { ok: true, grant };
  });

  app.get("/me/api-tokens", async (request) => {
    const { user } = await requireSessionUser(context, request);
    return context.prisma.apiCredential.findMany({
      where: {
        userId: user.id,
        type: CredentialType.PERSONAL_ACCESS_TOKEN
      },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/me/api-tokens", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const input = apiKeySchema.parse(request.body);
    const secret = `ospat_${randomToken(18)}`;
    const credential = await context.prisma.apiCredential.create({
      data: {
        userId: user.id,
        type: CredentialType.PERSONAL_ACCESS_TOKEN,
        name: input.name,
        prefix: secret.slice(0, 12),
        secretHash: sha256(secret),
        scopes: asJson(input.scopes),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null
      }
    });

    return {
      ok: true,
      credential,
      secret
    };
  });

  app.delete("/me/api-tokens/:credentialId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const params = z.object({ credentialId: z.string().min(1) }).parse(request.params);
    await context.prisma.apiCredential.updateMany({
      where: {
        id: params.credentialId,
        userId: user.id
      },
      data: {
        revokedAt: new Date()
      }
    });

    return { ok: true };
  });

  app.get("/workspaces/:workspaceId/api-keys", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "api_keys.manage");

    return context.prisma.apiCredential.findMany({
      where: {
        workspaceId,
        type: CredentialType.WORKSPACE_API_KEY
      },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/workspaces/:workspaceId/api-keys", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "api_keys.manage");
    const input = apiKeySchema.parse(request.body);

    const secret = `oswk_${randomToken(18)}`;
    const credential = await context.prisma.apiCredential.create({
      data: {
        workspaceId,
        type: CredentialType.WORKSPACE_API_KEY,
        name: input.name,
        prefix: secret.slice(0, 10),
        secretHash: sha256(secret),
        scopes: asJson(input.scopes),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "api_key.created",
      targetType: "api_credential",
      targetId: credential.id,
      metadata: { name: credential.name, scopes: input.scopes }
    });

    await dispatchWebhookEvent(context, workspaceId, "api_key.created", {
      credentialId: credential.id,
      workspaceId,
      name: credential.name
    });

    return {
      ok: true,
      credential,
      secret
    };
  });

  app.delete("/workspaces/:workspaceId/api-keys/:credentialId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    const params = z.object({ credentialId: z.string().min(1) }).parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "api_keys.manage");

    await context.prisma.apiCredential.updateMany({
      where: {
        id: params.credentialId,
        workspaceId
      },
      data: {
        revokedAt: new Date()
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "api_key.revoked",
      targetType: "api_credential",
      targetId: params.credentialId
    });

    await dispatchWebhookEvent(context, workspaceId, "api_key.revoked", {
      credentialId: params.credentialId,
      workspaceId
    });

    return { ok: true };
  });

  app.get("/workspaces/:workspaceId/webhooks", async (request) => {
    const { user } = await requireSessionUser(context, request);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "webhooks.manage");

    return context.prisma.webhookEndpoint.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" }
    });
  });

  app.post("/workspaces/:workspaceId/webhooks", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "webhooks.manage");
    const input = webhookSchema.parse(request.body);

    const secret = `oshk_${randomToken(18)}`;
    const endpoint = await context.prisma.webhookEndpoint.create({
      data: {
        workspaceId,
        name: input.name,
        url: input.url,
        events: asJson(input.events),
        secretEncrypted: encrypt(context.config.TOKEN_ENCRYPTION_KEY, secret)
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "webhook.created",
      targetType: "webhook",
      targetId: endpoint.id
    });

    return {
      ok: true,
      endpoint,
      secret
    };
  });

  app.delete("/workspaces/:workspaceId/webhooks/:endpointId", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const { workspaceId } = paramsSchema.parse(request.params);
    const params = z.object({ endpointId: z.string().min(1) }).parse(request.params);
    await requireWorkspacePermission(context, user.id, workspaceId, "webhooks.manage");

    await context.prisma.webhookEndpoint.deleteMany({
      where: {
        id: params.endpointId,
        workspaceId
      }
    });

    await writeAuditLog(context, {
      workspaceId,
      actorId: user.id,
      action: "webhook.deleted",
      targetType: "webhook",
      targetId: params.endpointId
    });

    return { ok: true };
  });
}
