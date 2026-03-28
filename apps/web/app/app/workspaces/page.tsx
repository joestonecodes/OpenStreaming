"use client";

import { FormEvent, useState } from "react";

import { Button, Card, Field, TextArea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function WorkspacesPage() {
  const { session, refresh, setActiveWorkspaceId } = useSession();
  const [error, setError] = useState<string | null>(null);

  const createWorkspace = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    try {
      const response = await apiFetch<{ workspace: { id: string } }>("/workspaces", {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {
          name: form.get("name"),
          description: form.get("description")
        }
      });
      await refresh();
      setActiveWorkspaceId(response.workspace.id);
      formElement.reset();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create workspace.");
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_0.9fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Your Workspaces</p>
        <div className="mt-6 space-y-4">
          {session?.memberships?.map((membership) => (
            <div key={membership.workspaceId} className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold text-ink">{membership.workspaceName}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    Role: {membership.role.name} · Slug: {membership.workspaceSlug}
                  </p>
                </div>
                <Button tone="ghost" onClick={() => setActiveWorkspaceId(membership.workspaceId)}>
                  Make active
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create Workspace</p>
        <form className="mt-6 space-y-4" onSubmit={createWorkspace}>
          <Field label="Workspace name" name="name" required />
          <TextArea label="Description" name="description" />
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button type="submit">Create workspace</Button>
        </form>
      </Card>
    </div>
  );
}
