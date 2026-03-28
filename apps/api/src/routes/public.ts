import type { FastifyInstance } from "fastify";

import { entitlementTiers } from "@openstream/shared";

import type { AppContext } from "../types/context.js";

export async function registerPublicRoutes(app: FastifyInstance, context: AppContext) {
  app.get("/health/live", async () => ({
    ok: true,
    service: "api"
  }));

  app.get("/health/ready", async () => {
    const [database, storage, livekit] = await Promise.allSettled([
      context.prisma.$queryRaw`SELECT 1`,
      context.storage.healthcheck(),
      fetch(context.config.LIVEKIT_API_URL, {
        signal: AbortSignal.timeout(2000)
      })
    ]);

    return {
      ok: database.status === "fulfilled" && storage.status === "fulfilled" && livekit.status === "fulfilled",
      checks: {
        database: database.status === "fulfilled",
        storage: storage.status === "fulfilled",
        redis: Boolean(context.redis),
        livekit: livekit.status === "fulfilled"
      }
    };
  });

  app.get("/public/bootstrap-status", async () => {
    const userCount = await context.prisma.user.count();
    return {
      configured: userCount > 0,
      requiresBootstrap: userCount === 0,
      instanceName: context.config.INSTANCE_NAME
    };
  });

  app.get("/public/pricing", async () => ({
    instanceName: context.config.INSTANCE_NAME,
    tiers: entitlementTiers
  }));
}
