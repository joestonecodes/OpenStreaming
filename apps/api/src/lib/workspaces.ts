import { defaultRoleTemplates } from "@openstream/shared";

import type { PrismaClient } from "@prisma/client";

import { buildUniqueSlug } from "./slug.js";

async function generateWorkspaceSlug(prisma: PrismaClient, name: string) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = buildUniqueSlug(name, attempt === 0 ? undefined : `${attempt + 1}`);
    const exists = await prisma.workspace.findUnique({ where: { slug } });

    if (!exists) {
      return slug;
    }
  }

  return buildUniqueSlug(name, Date.now().toString(36));
}

export async function createWorkspaceWithOwner(
  prisma: PrismaClient,
  input: { name: string; ownerUserId: string; tier: string }
) {
  const slug = await generateWorkspaceSlug(prisma, input.name);

  return prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.create({
      data: {
        name: input.name,
        slug,
        tier: input.tier
      }
    });

    const roles = await Promise.all(
      defaultRoleTemplates.map((role) =>
        tx.role.create({
          data: {
            workspaceId: workspace.id,
            key: role.key,
            name: role.name,
            description: role.description,
            isSystem: true,
            permissions: role.permissions
          }
        })
      )
    );

    const ownerRole = roles.find((role) => role.key === "owner");

    if (!ownerRole) {
      throw new Error("Owner role was not created.");
    }

    await tx.membership.create({
      data: {
        userId: input.ownerUserId,
        workspaceId: workspace.id,
        roleId: ownerRole.id
      }
    });

    return workspace;
  });
}
