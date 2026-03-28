"use client";

import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Credential = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  revokedAt: string | null;
};

export default function ApiPage() {
  const { activeWorkspaceId, session } = useSession();
  const [workspaceKeys, setWorkspaceKeys] = useState<Credential[]>([]);
  const [personalTokens, setPersonalTokens] = useState<Credential[]>([]);
  const [latestSecret, setLatestSecret] = useState<string | null>(null);

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const [workspaceData, personalData] = await Promise.all([
      apiFetch<Credential[]>(`/workspaces/${activeWorkspaceId}/api-keys`),
      apiFetch<Credential[]>("/me/api-tokens")
    ]);

    setWorkspaceKeys(workspaceData);
    setPersonalTokens(personalData);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const createWorkspaceKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const response = await apiFetch<{ secret: string }>(`/workspaces/${activeWorkspaceId}/api-keys`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        name: form.get("name"),
        scopes: String(form.get("scopes"))
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      }
    });
    setLatestSecret(response.secret);
    formElement.reset();
    await load();
  };

  const createPersonalToken = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const response = await apiFetch<{ secret: string }>("/me/api-tokens", {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        name: form.get("name"),
        scopes: String(form.get("scopes"))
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
    <div className="space-y-6">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Latest generated secret</p>
        <p className="mt-4 rounded-2xl bg-white p-4 font-[var(--font-mono)] text-sm">{latestSecret ?? "Generate a token to reveal its secret once."}</p>
      </Card>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Workspace API Keys</p>
          <form className="mt-6 space-y-4" onSubmit={createWorkspaceKey}>
            <Field label="Key name" name="name" required />
            <Field label="Scopes" name="scopes" placeholder="destinations:write,assets:read" required />
            <Button type="submit">Create workspace key</Button>
          </form>
          <div className="mt-6 space-y-3">
            {workspaceKeys.map((item) => (
              <div key={item.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="font-medium text-ink">{item.name}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{item.prefix}</p>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Personal Access Tokens</p>
          <form className="mt-6 space-y-4" onSubmit={createPersonalToken}>
            <Field label="Token name" name="name" required />
            <Field label="Scopes" name="scopes" placeholder="profile:read,workspaces:read" required />
            <Button type="submit">Create personal token</Button>
          </form>
          <div className="mt-6 space-y-3">
            {personalTokens.map((item) => (
              <div key={item.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="font-medium text-ink">{item.name}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{item.prefix}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
