import type { FastifyInstance } from "fastify";

import type { AppContext } from "../types/context.js";
import { requireSessionUser } from "../lib/auth.js";
import { AppError } from "../lib/http.js";

export async function registerAdminRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/admin/overview", async (request) => {
    const { user } = await requireSessionUser(context, request);

    if (!user.isInstanceAdmin) {
      throw new AppError("Instance admin access required.", 403);
    }

    const [users, workspaces, destinations, assets, webhooks, sessions] = await Promise.all([
      context.prisma.user.count(),
      context.prisma.workspace.count(),
      context.prisma.destination.count(),
      context.prisma.asset.count({ where: { deletedAt: null } }),
      context.prisma.webhookEndpoint.count(),
      context.prisma.session.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } })
    ]);

    const readiness = await app.inject({ method: "GET", url: "/health/ready" });

    return {
      instanceName: context.config.INSTANCE_NAME,
      metrics: {
        users,
        workspaces,
        destinations,
        assets,
        webhooks,
        activeSessions: sessions
      },
      readiness: readiness.json()
    };
  });

  app.get("/admin/users", async (request) => {
    const { user } = await requireSessionUser(context, request);

    if (!user.isInstanceAdmin) {
      throw new AppError("Instance admin access required.", 403);
    }

    return context.prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        memberships: {
          include: {
            workspace: true,
            role: true
          }
        }
      }
    });
  });

  app.get("/admin/workspaces", async (request) => {
    const { user } = await requireSessionUser(context, request);

    if (!user.isInstanceAdmin) {
      throw new AppError("Instance admin access required.", 403);
    }

    return context.prisma.workspace.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        memberships: {
          include: {
            user: true,
            role: true
          }
        },
        destinations: true,
        webhookEndpoints: true
      }
    });
  });
}
