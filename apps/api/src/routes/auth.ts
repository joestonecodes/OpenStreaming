import type { FastifyInstance } from "fastify";

import { z } from "zod";

import type { AppContext } from "../types/context.js";
import { createSession, clearSessionCookie, getSessionUser, hashPassword, requireCsrf, requireSessionUser, setSessionCookie, verifyPassword } from "../lib/auth.js";
import { randomToken, sha256 } from "../lib/crypto.js";
import { AppError } from "../lib/http.js";
import { createWorkspaceWithOwner } from "../lib/workspaces.js";
import { daysFromNow, hoursFromNow } from "../lib/time.js";
import { writeAuditLog } from "../lib/audit.js";

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128)
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128)
});

const tokenSchema = z.object({
  token: z.string().min(12)
});

const forgotPasswordSchema = z.object({
  email: z.string().email()
});

const resetPasswordSchema = z.object({
  token: z.string().min(12),
  password: z.string().min(8).max(128)
});

const profileSchema = z.object({
  name: z.string().min(2).max(80),
  preferences: z.record(z.string(), z.any()).optional()
});

export async function registerAuthRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/auth/me", async (request) => {
    const sessionUser = await getSessionUser(context, request);

    if (!sessionUser) {
      return { authenticated: false };
    }

    const memberships = await context.prisma.membership.findMany({
      where: { userId: sessionUser.user.id, status: "ACTIVE" },
      include: {
        workspace: true,
        role: true
      },
      orderBy: { createdAt: "asc" }
    });

    return {
      authenticated: true,
      csrfToken: sessionUser.session.csrfToken,
      user: {
        id: sessionUser.user.id,
        email: sessionUser.user.email,
        name: sessionUser.user.name,
        emailVerifiedAt: sessionUser.user.emailVerifiedAt,
        isInstanceAdmin: sessionUser.user.isInstanceAdmin,
        preferences: sessionUser.user.preferences
      },
      memberships: memberships.map((membership) => ({
        id: membership.id,
        workspaceId: membership.workspaceId,
        workspaceName: membership.workspace.name,
        workspaceSlug: membership.workspace.slug,
        role: {
          id: membership.role.id,
          key: membership.role.key,
          name: membership.role.name,
          permissions: membership.role.permissions
        }
      }))
    };
  });

  app.post("/auth/register", async (request) => {
    const input = registerSchema.parse(request.body);
    const existing = await context.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() }
    });

    if (existing) {
      throw new AppError("An account with that email already exists.", 409);
    }

    const isFirstUser = (await context.prisma.user.count()) === 0;
    const passwordHash = await hashPassword(input.password);

    const user = await context.prisma.user.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase(),
        passwordHash,
        isInstanceAdmin: isFirstUser
      }
    });

    await createWorkspaceWithOwner(context.prisma, {
      name: `${input.name}'s Workspace`,
      ownerUserId: user.id,
      tier: context.config.ENTITLEMENT_DEFAULT_TIER
    });

    const token = randomToken(24);
    await context.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: hoursFromNow(24)
      }
    });

    const verifyLink = `${context.config.APP_URL}/verify-email?token=${token}`;
    await context.queues.enqueueEmail({
      to: user.email,
      subject: "Verify your OpenStream account",
      text: `Verify your account: ${verifyLink}`,
      html: `<p>Verify your OpenStream account.</p><p><a href="${verifyLink}">${verifyLink}</a></p>`
    });

    await writeAuditLog(context, {
      actorId: user.id,
      action: "auth.registered",
      targetType: "user",
      targetId: user.id
    });

    return {
      ok: true,
      requiresEmailVerification: true
    };
  });

  app.post("/auth/login", async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const user = await context.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() }
    });

    if (!user) {
      throw new AppError("Invalid email or password.", 401);
    }

    const validPassword = await verifyPassword(user.passwordHash, input.password);

    if (!validPassword) {
      throw new AppError("Invalid email or password.", 401);
    }

    if (!user.emailVerifiedAt) {
      throw new AppError("Verify your email before signing in.", 403, {
        code: "EMAIL_NOT_VERIFIED"
      });
    }

    const { token, session } = await createSession(context, user.id, request);
    setSessionCookie(context, reply, token);

    return {
      ok: true,
      csrfToken: session.csrfToken
    };
  });

  app.post("/auth/logout", async (request, reply) => {
    const sessionUser = await getSessionUser(context, request);

    if (sessionUser) {
      requireCsrf(request, sessionUser.session.csrfToken);
      await context.prisma.session.update({
        where: { id: sessionUser.session.id },
        data: { revokedAt: new Date() }
      });
    }

    clearSessionCookie(context, reply);
    return { ok: true };
  });

  app.post("/auth/verify-email/resend", async (request) => {
    const { user } = await requireSessionUser(context, request);

    if (user.emailVerifiedAt) {
      return { ok: true };
    }

    const token = randomToken(24);
    await context.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: hoursFromNow(24)
      }
    });

    const verifyLink = `${context.config.APP_URL}/verify-email?token=${token}`;
    await context.queues.enqueueEmail({
      to: user.email,
      subject: "Verify your OpenStream account",
      text: `Verify your account: ${verifyLink}`,
      html: `<p>Verify your OpenStream account.</p><p><a href="${verifyLink}">${verifyLink}</a></p>`
    });

    return { ok: true };
  });

  app.post("/auth/verify-email/consume", async (request) => {
    const input = tokenSchema.parse(request.body);
    const record = await context.prisma.emailVerificationToken.findUnique({
      where: { tokenHash: sha256(input.token) },
      include: { user: true }
    });

    if (!record || record.consumedAt || record.expiresAt < new Date()) {
      throw new AppError("Verification token is invalid or expired.", 400);
    }

    await context.prisma.$transaction([
      context.prisma.user.update({
        where: { id: record.userId },
        data: { emailVerifiedAt: new Date() }
      }),
      context.prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { consumedAt: new Date() }
      })
    ]);

    return { ok: true };
  });

  app.post("/auth/password/forgot", async (request) => {
    const input = forgotPasswordSchema.parse(request.body);
    const user = await context.prisma.user.findUnique({
      where: { email: input.email.toLowerCase() }
    });

    if (!user) {
      return { ok: true };
    }

    const token = randomToken(24);
    await context.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: hoursFromNow(2)
      }
    });

    const resetLink = `${context.config.APP_URL}/reset-password?token=${token}`;
    await context.queues.enqueueEmail({
      to: user.email,
      subject: "Reset your OpenStream password",
      text: `Reset your password: ${resetLink}`,
      html: `<p>Reset your OpenStream password.</p><p><a href="${resetLink}">${resetLink}</a></p>`
    });

    return { ok: true };
  });

  app.post("/auth/password/reset", async (request) => {
    const input = resetPasswordSchema.parse(request.body);
    const token = await context.prisma.passwordResetToken.findUnique({
      where: { tokenHash: sha256(input.token) }
    });

    if (!token || token.consumedAt || token.expiresAt < new Date()) {
      throw new AppError("Reset token is invalid or expired.", 400);
    }

    const passwordHash = await hashPassword(input.password);

    await context.prisma.$transaction([
      context.prisma.user.update({
        where: { id: token.userId },
        data: { passwordHash }
      }),
      context.prisma.passwordResetToken.update({
        where: { id: token.id },
        data: { consumedAt: new Date() }
      }),
      context.prisma.session.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: new Date() }
      })
    ]);

    return { ok: true };
  });

  app.get("/auth/sessions", async (request) => {
    const { user, session } = await requireSessionUser(context, request);
    const sessions = await context.prisma.session.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" }
    });

    return sessions.map((item) => ({
      id: item.id,
      userAgent: item.userAgent,
      ipAddress: item.ipAddress,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      revokedAt: item.revokedAt,
      current: item.id === session.id
    }));
  });

  app.delete("/auth/sessions/:sessionId", async (request, reply) => {
    const { session, user } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);

    const params = z.object({ sessionId: z.string().min(1) }).parse(request.params);
    const target = await context.prisma.session.findFirst({
      where: { id: params.sessionId, userId: user.id }
    });

    if (!target) {
      throw new AppError("Session not found.", 404);
    }

    await context.prisma.session.update({
      where: { id: target.id },
      data: { revokedAt: new Date() }
    });

    if (target.id === session.id) {
      clearSessionCookie(context, reply);
    }

    return { ok: true };
  });

  app.patch("/auth/profile", async (request) => {
    const { session, user } = await requireSessionUser(context, request);
    requireCsrf(request, session.csrfToken);
    const input = profileSchema.parse(request.body);

    const updated = await context.prisma.user.update({
      where: { id: user.id },
      data: {
        name: input.name,
        preferences: input.preferences ?? undefined
      }
    });

    return {
      ok: true,
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        preferences: updated.preferences
      }
    };
  });
}
