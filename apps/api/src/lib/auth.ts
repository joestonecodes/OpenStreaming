import argon2 from "argon2";
import type { FastifyReply, FastifyRequest } from "fastify";

import type { AppContext } from "../types/context.js";
import { AppError } from "./http.js";
import { daysFromNow } from "./time.js";
import { randomToken, sha256 } from "./crypto.js";

export async function hashPassword(password: string) {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(passwordHash: string, password: string) {
  return argon2.verify(passwordHash, password);
}

export async function createSession(
  context: AppContext,
  userId: string,
  request: FastifyRequest
) {
  const token = randomToken(32);
  const csrfToken = randomToken(24);
  const session = await context.prisma.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      csrfToken,
      userAgent: request.headers["user-agent"],
      ipAddress: request.ip,
      expiresAt: daysFromNow(30)
    }
  });

  return { token, session };
}

export function setSessionCookie(context: AppContext, reply: FastifyReply, token: string) {
  reply.setCookie(context.config.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: context.config.isProduction,
    sameSite: "lax",
    path: "/",
    expires: daysFromNow(30)
  });
}

export function clearSessionCookie(context: AppContext, reply: FastifyReply) {
  reply.clearCookie(context.config.SESSION_COOKIE_NAME, {
    path: "/"
  });
}

export async function getSessionUser(context: AppContext, request: FastifyRequest) {
  const sessionToken = request.cookies[context.config.SESSION_COOKIE_NAME];

  if (!sessionToken) {
    return null;
  }

  return getSessionUserFromToken(context, sessionToken);
}

export async function getSessionUserFromToken(context: AppContext, sessionToken: string) {
  if (!sessionToken) {
    return null;
  }

  const session = await context.prisma.session.findUnique({
    where: { tokenHash: sha256(sessionToken) },
    include: { user: true }
  });

  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    return null;
  }

  await context.prisma.session.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() }
  });

  return { session, user: session.user };
}

export async function requireSessionUser(context: AppContext, request: FastifyRequest) {
  const sessionUser = await getSessionUser(context, request);

  if (!sessionUser) {
    throw new AppError("Authentication required.", 401);
  }

  return sessionUser;
}

export function requireCsrf(request: FastifyRequest, csrfToken: string) {
  const headerToken = request.headers["x-csrf-token"];

  if (!headerToken || headerToken !== csrfToken) {
    throw new AppError("CSRF validation failed.", 403);
  }
}
