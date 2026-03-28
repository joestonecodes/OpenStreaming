"use client";

import { useEffect, useState } from "react";

import { Card, Badge } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type WorkspaceSummary = {
  id: string;
  name: string;
  description: string | null;
  tier: string;
};

export default function DashboardPage() {
  const { activeWorkspaceId, session } = useSession();
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [counts, setCounts] = useState<{ members: number; destinations: number; assets: number; audit: number } | null>(null);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    void Promise.all([
      apiFetch<WorkspaceSummary>(`/workspaces/${activeWorkspaceId}`),
      apiFetch<Array<unknown>>(`/workspaces/${activeWorkspaceId}/members`),
      apiFetch<Array<unknown>>(`/workspaces/${activeWorkspaceId}/destinations`),
      apiFetch<Array<unknown>>(`/workspaces/${activeWorkspaceId}/assets`),
      apiFetch<Array<unknown>>(`/workspaces/${activeWorkspaceId}/audit`)
    ]).then(([workspaceData, members, destinations, assets, audit]) => {
      setWorkspace(workspaceData);
      setCounts({
        members: members.length,
        destinations: destinations.length,
        assets: assets.length,
        audit: audit.length
      });
    });
  }, [activeWorkspaceId]);

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Dashboard</p>
            <h1 className="mt-3 text-4xl font-semibold text-ink">
              {workspace ? workspace.name : "Choose a workspace to begin"}
            </h1>
            <p className="mt-3 max-w-2xl text-[var(--muted)]">
              {workspace?.description ??
                "This control surface is wired to the live API slice: auth, roles, destinations, assets, webhooks, and audit logs."}
            </p>
          </div>
          {workspace ? <Badge>{workspace.tier}</Badge> : null}
        </div>
      </Card>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Members", value: counts?.members ?? 0 },
          { label: "Destinations", value: counts?.destinations ?? 0 },
          { label: "Assets", value: counts?.assets ?? 0 },
          { label: "Recent Audit Events", value: counts?.audit ?? 0 }
        ].map((item) => (
          <Card key={item.label}>
            <p className="text-sm text-[var(--muted)]">{item.label}</p>
            <p className="mt-3 text-5xl font-semibold text-ink">{item.value}</p>
          </Card>
        ))}
      </div>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Signed in as</p>
        <h2 className="mt-3 text-2xl font-semibold text-ink">{session?.user?.name}</h2>
        <p className="mt-2 text-[var(--muted)]">{session?.user?.email}</p>
      </Card>
    </div>
  );
}
