"use client";

import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Webhook = {
  id: string;
  name: string;
  url: string;
};

export default function WebhooksPage() {
  const { activeWorkspaceId, session } = useSession();
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [latestSecret, setLatestSecret] = useState<string | null>(null);

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const data = await apiFetch<Webhook[]>(`/workspaces/${activeWorkspaceId}/webhooks`);
    setWebhooks(data);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const createWebhook = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const response = await apiFetch<{ secret: string }>(`/workspaces/${activeWorkspaceId}/webhooks`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        name: form.get("name"),
        url: form.get("url"),
        events: String(form.get("events"))
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      }
    });
    setLatestSecret(response.secret);
    formElement.reset();
    await load();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_0.9fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Webhook endpoints</p>
        <div className="mt-6 space-y-4">
          {webhooks.map((hook) => (
            <div key={hook.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <p className="font-medium text-ink">{hook.name}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{hook.url}</p>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create endpoint</p>
        <form className="mt-6 space-y-4" onSubmit={createWebhook}>
          <Field label="Name" name="name" required />
          <Field label="URL" name="url" type="url" required />
          <Field label="Events" name="events" placeholder="workspace.invited,destination.created" required />
          {latestSecret ? <p className="rounded-2xl bg-white p-4 font-[var(--font-mono)] text-sm">{latestSecret}</p> : null}
          <Button type="submit">Create webhook</Button>
        </form>
      </Card>
    </div>
  );
}
