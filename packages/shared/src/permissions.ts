export const permissions = [
  "workspace.manage",
  "workspace.view",
  "members.manage",
  "roles.manage",
  "billing.manage",
  "studio.create",
  "studio.manage",
  "events.manage",
  "destinations.manage",
  "destinations.test",
  "assets.manage",
  "assets.view",
  "recordings.manage",
  "analytics.view",
  "comments.manage",
  "api_keys.manage",
  "webhooks.manage",
  "audit.view",
  "admin.instance"
] as const;

export type Permission = (typeof permissions)[number];

export type RoleTemplate = {
  description: string;
  key: string;
  name: string;
  permissions: Permission[];
};

export const defaultRoleTemplates: RoleTemplate[] = [
  {
    key: "owner",
    name: "Owner",
    description: "Full control over the workspace.",
    permissions: [...permissions]
  },
  {
    key: "admin",
    name: "Admin",
    description: "Operational management across the workspace.",
    permissions: permissions.filter((permission) => permission !== "billing.manage")
  },
  {
    key: "producer",
    name: "Producer",
    description: "Can manage operational production resources.",
    permissions: [
      "workspace.view",
      "studio.create",
      "studio.manage",
      "events.manage",
      "destinations.manage",
      "destinations.test",
      "assets.manage",
      "assets.view",
      "recordings.manage",
      "comments.manage",
      "analytics.view",
      "audit.view"
    ]
  },
  {
    key: "editor",
    name: "Editor",
    description: "Can manage assets and reusable content.",
    permissions: ["workspace.view", "assets.manage", "assets.view", "recordings.manage"]
  },
  {
    key: "host",
    name: "Host",
    description: "Can run studios and moderate show-level actions.",
    permissions: ["workspace.view", "studio.create", "studio.manage", "events.manage", "comments.manage", "assets.view"]
  },
  {
    key: "guest-manager",
    name: "Guest Manager",
    description: "Can manage guest access and invitations.",
    permissions: ["workspace.view", "studio.manage", "events.manage"]
  },
  {
    key: "analyst",
    name: "Analyst",
    description: "Read-only access to analytics and logs.",
    permissions: ["workspace.view", "analytics.view", "audit.view"]
  },
  {
    key: "billing",
    name: "Billing",
    description: "Can manage entitlements and billing-ready settings.",
    permissions: ["workspace.view", "billing.manage"]
  },
  {
    key: "viewer",
    name: "Viewer",
    description: "Read-only access to workspace data.",
    permissions: ["workspace.view", "assets.view"]
  }
];
