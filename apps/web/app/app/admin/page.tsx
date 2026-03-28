"use client";

import { useEffect, useState } from "react";

import { Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Overview = {
  instanceName: string;
  metrics: Record<string, number>;
  readiness: {
    ok: boolean;
    checks: Record<string, boolean>;
  };
};

export default function AdminPage() {
  const { session } = useSession();
  const [overview, setOverview] = useState<Overview | null>(null);

  useEffect(() => {
    if (!session?.user?.isInstanceAdmin) {
      return;
    }

    void apiFetch<Overview>("/admin/overview").then(setOverview);
  }, [session?.user?.isInstanceAdmin]);

  if (!session?.user?.isInstanceAdmin) {
    return <Card>Instance admin access is required for this page.</Card>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Instance Admin</p>
        <h1 className="mt-3 text-4xl font-semibold text-ink">{overview?.instanceName ?? "OpenStream"}</h1>
      </Card>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {overview &&
          Object.entries(overview.metrics).map(([key, value]) => (
            <Card key={key}>
              <p className="text-sm text-[var(--muted)]">{key}</p>
              <p className="mt-3 text-4xl font-semibold text-ink">{value}</p>
            </Card>
          ))}
      </div>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Readiness</p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {overview &&
            Object.entries(overview.readiness.checks).map(([key, value]) => (
              <div key={key} className="rounded-3xl border border-[var(--border)] bg-white p-4">
                <p className="font-medium text-ink">{key}</p>
                <p className="mt-2 text-sm text-[var(--muted)]">{value ? "Healthy" : "Needs attention"}</p>
              </div>
            ))}
        </div>
      </Card>
    </div>
  );
}
