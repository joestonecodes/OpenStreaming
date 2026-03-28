import { entitlementFeatures, entitlementTiers, type EntitlementFeature, type EntitlementValue } from "@openstream/shared";

import type { AppContext } from "../types/context.js";
import { AppError } from "./http.js";

export async function getWorkspaceEntitlements(context: AppContext, workspaceId: string) {
  const workspace = await context.prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: { entitlementGrants: true }
  });

  if (!workspace) {
    throw new AppError("Workspace not found.", 404);
  }

  const defaults = (
    entitlementTiers[workspace.tier] ??
    entitlementTiers[context.config.ENTITLEMENT_DEFAULT_TIER] ??
    entitlementTiers.community
  ) as Record<EntitlementFeature, EntitlementValue>;
  const result: Record<EntitlementFeature, EntitlementValue> = structuredClone(defaults);

  for (const grant of workspace.entitlementGrants) {
    if (entitlementFeatures.includes(grant.featureKey as EntitlementFeature)) {
      result[grant.featureKey as EntitlementFeature] = {
        enabled: grant.enabled,
        limit: grant.limitValue
      };
    }
  }

  return result;
}

export async function ensureWorkspaceLimit(
  context: AppContext,
  workspaceId: string,
  feature: EntitlementFeature,
  nextCount: number
) {
  const entitlements = await getWorkspaceEntitlements(context, workspaceId);
  const entitlement = entitlements[feature];

  if (!entitlement.enabled) {
    throw new AppError(`Entitlement ${feature} is disabled for this workspace.`, 403);
  }

  if (entitlement.limit !== null && nextCount > entitlement.limit) {
    throw new AppError(`Workspace limit reached for ${feature}.`, 403);
  }
}
