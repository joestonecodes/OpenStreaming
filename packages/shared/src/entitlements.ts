export const entitlementFeatures = [
  "members.max",
  "destinations.max",
  "assets.maxGb",
  "webhooks.enabled",
  "apiKeys.enabled",
  "customRoles.enabled",
  "recordings.retentionDays",
  "comments.aggregation",
  "studio.guests.max"
] as const;

export type EntitlementFeature = (typeof entitlementFeatures)[number];

export type EntitlementValue = {
  enabled: boolean;
  limit: number | null;
};

export const entitlementTiers: Record<
  string,
  Record<EntitlementFeature, EntitlementValue>
> = {
  community: {
    "members.max": { enabled: true, limit: 3 },
    "destinations.max": { enabled: true, limit: 3 },
    "assets.maxGb": { enabled: true, limit: 10 },
    "webhooks.enabled": { enabled: true, limit: null },
    "apiKeys.enabled": { enabled: true, limit: null },
    "customRoles.enabled": { enabled: false, limit: null },
    "recordings.retentionDays": { enabled: true, limit: 14 },
    "comments.aggregation": { enabled: false, limit: null },
    "studio.guests.max": { enabled: true, limit: 6 }
  },
  pro: {
    "members.max": { enabled: true, limit: 10 },
    "destinations.max": { enabled: true, limit: 8 },
    "assets.maxGb": { enabled: true, limit: 100 },
    "webhooks.enabled": { enabled: true, limit: null },
    "apiKeys.enabled": { enabled: true, limit: null },
    "customRoles.enabled": { enabled: true, limit: null },
    "recordings.retentionDays": { enabled: true, limit: 30 },
    "comments.aggregation": { enabled: true, limit: null },
    "studio.guests.max": { enabled: true, limit: 10 }
  },
  team: {
    "members.max": { enabled: true, limit: 25 },
    "destinations.max": { enabled: true, limit: 20 },
    "assets.maxGb": { enabled: true, limit: 500 },
    "webhooks.enabled": { enabled: true, limit: null },
    "apiKeys.enabled": { enabled: true, limit: null },
    "customRoles.enabled": { enabled: true, limit: null },
    "recordings.retentionDays": { enabled: true, limit: 90 },
    "comments.aggregation": { enabled: true, limit: null },
    "studio.guests.max": { enabled: true, limit: 15 }
  },
  enterprise: {
    "members.max": { enabled: true, limit: 1000 },
    "destinations.max": { enabled: true, limit: 1000 },
    "assets.maxGb": { enabled: true, limit: 5000 },
    "webhooks.enabled": { enabled: true, limit: null },
    "apiKeys.enabled": { enabled: true, limit: null },
    "customRoles.enabled": { enabled: true, limit: null },
    "recordings.retentionDays": { enabled: true, limit: 365 },
    "comments.aggregation": { enabled: true, limit: null },
    "studio.guests.max": { enabled: true, limit: 25 }
  }
};
