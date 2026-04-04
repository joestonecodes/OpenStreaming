"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import { type StudioSummary, formatStudioEnum, studioStatusTone } from "@/lib/studio";

export default function StudiosPage() {
  const { activeWorkspaceId } = useSession();
  const [studios, setStudios] = useState<StudioSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeWorkspaceId) {
      setStudios([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void apiFetch<StudioSummary[]>(`/workspaces/${activeWorkspaceId}/studios`)
      .then((response) => setStudios(response))
      .catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Unable to load studios."))
      .finally(() => setLoading(false));
  }, [activeWorkspaceId]);

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Studios</p>
            <h1 className="mt-3 text-4xl font-semibold text-ink">Reusable control rooms for every show</h1>
            <p className="mt-3 max-w-3xl text-[var(--muted)]">
              Create reusable browser studios, manage guest invites, run greenroom admissions, and switch scenes in real time.
            </p>
          </div>
          <Link href="/app/studios/new">
            <Button>Create studio</Button>
          </Link>
        </div>
      </Card>

      {!activeWorkspaceId ? (
        <Card>
          <p className="text-sm text-[var(--muted)]">Choose an active workspace to manage studios.</p>
        </Card>
      ) : null}

      {error ? (
        <Card>
          <p className="text-sm text-red-600">{error}</p>
        </Card>
      ) : null}

      {loading ? (
        <Card>
          <p className="text-sm text-[var(--muted)]">Loading studio inventory…</p>
        </Card>
      ) : null}

      {!loading && activeWorkspaceId ? (
        <div className="grid gap-6 xl:grid-cols-2">
          {studios.map((studio) => (
            <Card key={studio.id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-semibold text-ink">{studio.name}</h2>
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${studioStatusTone(studio.status)}`}>
                      {formatStudioEnum(studio.status)}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-[var(--muted)]">{studio.description ?? "No description yet."}</p>
                </div>
                <div className="flex gap-2">
                  <Link href={`/app/studios/${studio.id}/producer`}>
                    <Button>Open producer</Button>
                  </Link>
                  <Link href={`/app/studios/${studio.id}`}>
                    <Button tone="secondary">Control room</Button>
                  </Link>
                  <Link href={`/app/studios/${studio.id}/stage`}>
                    <Button tone="ghost">Stage editor</Button>
                  </Link>
                </div>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Scenes</p>
                  <p className="mt-2 text-2xl font-semibold text-ink">{studio.sceneCount}</p>
                </div>
                <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Participants</p>
                  <p className="mt-2 text-2xl font-semibold text-ink">{studio.participantCount}</p>
                </div>
                <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-frame/55">On stage</p>
                  <p className="mt-2 text-2xl font-semibold text-ink">{studio.onStageCount}</p>
                </div>
              </div>
            </Card>
          ))}
          {!studios.length ? (
            <Card>
              <p className="text-lg font-semibold text-ink">No studios yet</p>
              <p className="mt-2 text-sm text-[var(--muted)]">Create your first reusable studio to start inviting guests and running live shows.</p>
              <Link href="/app/studios/new" className="mt-5 inline-block">
                <Button>Create first studio</Button>
              </Link>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
