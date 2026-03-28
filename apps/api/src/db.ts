import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var __openstreamPrisma: PrismaClient | undefined;
}

export function getPrismaClient() {
  if (!globalThis.__openstreamPrisma) {
    globalThis.__openstreamPrisma = new PrismaClient();
  }

  return globalThis.__openstreamPrisma;
}
