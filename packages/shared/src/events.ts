export const webhookEvents = [
  "workspace.invited",
  "member.role_changed",
  "destination.created",
  "destination.deleted",
  "api_key.created",
  "api_key.revoked",
  "event.created",
  "event.updated",
  "event.deleted",
  "event.status_changed",
  "studio.updated",
  "guest.joined",
  "guest.left"
] as const;

export type WebhookEvent = (typeof webhookEvents)[number];
