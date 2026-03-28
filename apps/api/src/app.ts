import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import sensible from "@fastify/sensible";
import nodemailer from "nodemailer";
import Redis from "ioredis";

import { getConfig } from "./config.js";
import { getPrismaClient } from "./db.js";
import { AppError, isFastifyError } from "./lib/http.js";
import { createQueueService } from "./lib/queues.js";
import { createStorageService } from "./lib/storage.js";
import { createStudioRealtimeService } from "./lib/studio-realtime.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerEventRoutes } from "./routes/events.js";
import { registerPublicRoutes } from "./routes/public.js";
import { registerResourceRoutes } from "./routes/resources.js";
import { registerStudioRoutes } from "./routes/studios.js";
import { registerWorkspaceRoutes } from "./routes/workspaces.js";

export async function buildApp() {
  const config = getConfig();
  const prisma = getPrismaClient();
  const redis = config.QUEUE_DRIVER === "bullmq" ? new Redis(config.REDIS_URL, { maxRetriesPerRequest: null }) : null;
  const storage = createStorageService(config);
  const transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: false,
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASSWORD } : undefined
  });
  const queues = await createQueueService(config, transporter);
  await storage.ensureBucket();

  const app = Fastify({
    logger: {
      level: config.NODE_ENV === "development" ? "info" : "warn"
    },
    trustProxy: config.TRUSTED_PROXY
  });

  const context = {
    config,
    prisma,
    redis,
    queues,
    storage,
    studioRealtime: createStudioRealtimeService({
      config,
      prisma
    })
  };

  await app.register(sensible);
  await app.register(cookie, { secret: config.SESSION_SECRET });
  await app.register(cors, {
    origin: config.PUBLIC_ORIGIN,
    credentials: true
  });
  await app.register(rateLimit, {
    global: true,
    max: 200,
    timeWindow: "1 minute"
  });

  app.addHook("onRequest", async (request) => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
      const origin = request.headers.origin;
      if (origin && origin !== context.config.PUBLIC_ORIGIN && origin !== context.config.APP_URL) {
        throw new AppError("Origin not allowed.", 403);
      }
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: error.message,
        details: error.details ?? null
      });
    }

    if (isFastifyError(error)) {
      return reply.status(error.statusCode ?? 500).send({
        error: error.message
      });
    }

    app.log.error(error);
    return reply.status(500).send({
      error: "Internal server error."
    });
  });

  context.studioRealtime.attach(app.server);

  await registerPublicRoutes(app, context);
  await registerAuthRoutes(app, context);
  await registerWorkspaceRoutes(app, context);
  await registerEventRoutes(app, context);
  await registerStudioRoutes(app, context);
  await registerResourceRoutes(app, context);
  await registerAdminRoutes(app, context);

  app.addHook("onClose", async () => {
    await Promise.allSettled([queues.close(), redis?.quit(), prisma.$disconnect()]);
  });

  return app;
}
