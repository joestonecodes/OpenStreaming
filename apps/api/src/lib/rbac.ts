import type { Permission } from "@openstream/shared";

import type { AppContext } from "../types/context.js";
import { AppError } from "./http.js";

export async function getMembership(
  context: AppContext,
  userId: string,
  workspaceId: string
) {
  return context.prisma.membership.findUnique({
    where: {
      userId_workspaceId: {
        userId,
        workspaceId
      }
    },
    include: {
      role: true,
      workspace: true
    }
  });
}

export async function requireWorkspacePermission(
  context: AppContext,
  userId: string,
  workspaceId: string,
  permission: Permission
) {
  const membership = await getMembership(context, userId, workspaceId);

  if (!membership || membership.status !== "ACTIVE") {
    throw new AppError("You do not have access to this workspace.", 403);
  }

  const permissions = membership.role.permissions as Permission[];

  if (!permissions.includes(permission)) {
    throw new AppError("You do not have permission to perform this action.", 403);
  }

  return membership;
}

export function serializeRolePermissions(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
