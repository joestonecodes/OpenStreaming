import type { AppContext } from "../types/context.js";
import { asJson } from "./json.js";

type AuditInput = {
  action: string;
  actorId?: string | null;
  metadata?: Record<string, unknown>;
  targetId: string;
  targetType: string;
  workspaceId?: string | null;
};

export async function writeAuditLog(context: AppContext, input: AuditInput) {
  return context.prisma.auditLog.create({
    data: {
      workspaceId: input.workspaceId ?? null,
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      metadata: asJson(input.metadata ?? {})
    }
  });
}
