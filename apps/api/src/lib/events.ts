import type { AppContext } from "../types/context.js";

export async function dispatchWebhookEvent(
  context: AppContext,
  workspaceId: string,
  event: string,
  payload: Record<string, unknown>
) {
  const webhooks = await context.prisma.webhookEndpoint.findMany({
    where: {
      workspaceId,
      isActive: true
    }
  });

  for (const webhook of webhooks) {
    const events = Array.isArray(webhook.events) ? webhook.events : [];

    if (events.includes(event)) {
      await context.queues.enqueueWebhook({
        url: webhook.url,
        event,
        payload,
        secretEncrypted: webhook.secretEncrypted
      });
    }
  }
}
