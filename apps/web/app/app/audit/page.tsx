"use client";

import { useEffect, useState } from "react";

import { Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type AuditLog = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
  actor: { email: string; name: string } | null;
};

export default function AuditPage() {
  const { activeWorkspaceId } = useSession();
  const [logs, setLogs] = useState<AuditLog[]>([]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    void apiFetch<AuditLog[]>(`/workspaces/${activeWorkspaceId}/audit`).then(setLogs);
  }, [activeWorkspaceId]);

  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Audit Log</p>
      <div className="mt-6 space-y-4">
        {logs.map((log) => (
          <div key={log.id} className="rounded-3xl border border-[var(--border)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-medium text-ink">{log.action}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {log.actor?.email ?? "System"} · {log.targetType} · {new Date(log.createdAt).toLocaleString()}
                </p>
              </div>
              <p className="text-xs uppercase tracking-[0.2em] text-frame/50">{log.targetId}</p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
