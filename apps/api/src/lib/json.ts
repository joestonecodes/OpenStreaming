import type { Prisma } from "@prisma/client";

export function asJson(value: unknown) {
  return value as Prisma.InputJsonValue;
}
