"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { Button, Card, Field, TextArea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import { type StudioSnapshot } from "@/lib/studio";

export default function CreateStudioPage() {
  const router = useRouter();
  const { activeWorkspaceId, session } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!activeWorkspaceId || !session?.csrfToken) {
      setError("Choose an active workspace before creating a studio.");
      return;
    }

    setLoading(true);
    setError(null);
    const form = new FormData(event.currentTarget);

    try {
      const response = await apiFetch<{ ok: true; snapshot: StudioSnapshot }>(`/workspaces/${activeWorkspaceId}/studios`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {
          name: form.get("name"),
          description: form.get("description"),
          isReusable: form.get("isReusable") === "on"
        }
      });

      router.push(`/app/studios/${response.snapshot.studio.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create the studio.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create Studio</p>
        <h1 className="mt-3 text-4xl font-semibold text-ink">Launch a reusable control room</h1>
        <form className="mt-8 space-y-4" onSubmit={onSubmit}>
          <Field label="Studio name" name="name" required />
          <TextArea label="Show description" name="description" placeholder="Weekly interview studio for podcast guests, screen shares, and branded cutaways." />
          <label className="flex items-center gap-3 rounded-3xl border border-[var(--border)] bg-white px-4 py-4 text-sm text-ink">
            <input className="h-4 w-4 accent-[var(--signal)]" defaultChecked name="isReusable" type="checkbox" />
            Reusable studio template
          </label>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button disabled={loading} type="submit">
            {loading ? "Creating studio…" : "Create studio"}
          </Button>
        </form>
      </Card>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">What gets created</p>
        <div className="mt-6 space-y-4 text-sm text-[var(--muted)]">
          <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <p className="font-medium text-ink">Default scenes</p>
            <p className="mt-2">Host Focus, Interview, and Grid are created automatically so the control room is useful from the first open.</p>
          </div>
          <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <p className="font-medium text-ink">Guest links</p>
            <p className="mt-2">Hosts can generate secure guest invite links, admit people from greenroom, and move them between backstage and on-stage.</p>
          </div>
          <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <p className="font-medium text-ink">Live state sync</p>
            <p className="mt-2">Scene changes, participant status, and studio status updates are pushed through the API WebSocket channel in real time.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
