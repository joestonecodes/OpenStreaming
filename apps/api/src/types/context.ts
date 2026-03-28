import type { PrismaClient, Session, User } from "@prisma/client";
import type { Redis } from "ioredis";

import type { AppConfig } from "../config.js";
import type { QueueService } from "../lib/queues.js";
import type { StudioRealtimeService } from "../lib/studio-realtime.js";
import type { StorageService } from "../lib/storage.js";

export type SessionUser = {
  session: Session;
  user: User;
};

export type AppContext = {
  config: AppConfig;
  prisma: PrismaClient;
  redis: Redis | null;
  queues: QueueService;
  studioRealtime: StudioRealtimeService;
  storage: StorageService;
};
