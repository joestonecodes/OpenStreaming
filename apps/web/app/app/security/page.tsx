"use client";

import { useEffect, useState } from "react";

import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type SessionRow = {
  id: string;
  current: boolean;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  revokedAt: string | null;
};

export default function SecurityPage() {
  const { session, refresh } = useSession();
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  const loadSessions = async () => {
    const data = await apiFetch<SessionRow[]>("/auth/sessions");
    setSessions(data);
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const revokeSession = async (sessionId: string) => {
    if (!session?.csrfToken) {
      return;
    }

    await apiFetch(`/auth/sessions/${sessionId}`, {
      method: "DELETE",
      csrfToken: session.csrfToken
    });
    await refresh();
    await loadSessions();
  };

  const resendVerification = async () => {
    await apiFetch("/auth/verify-email/resend", {
      method: "POST"
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <h1 className="text-3xl font-semibold text-ink">Security</h1>
        <p className="mt-3 text-[var(--muted)]">
          Manage email verification state and revoke active sessions.
        </p>
        {!session?.user?.emailVerifiedAt ? (
          <Button className="mt-6" onClick={resendVerification}>
            Resend verification email
          </Button>
        ) : null}
      </Card>
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Sessions</p>
        <div className="mt-6 space-y-3">
          {sessions.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-white p-4">
              <div>
                <p className="font-medium text-ink">{item.current ? "Current session" : "Active session"}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{item.userAgent ?? "Unknown browser"} · {item.ipAddress ?? "Unknown IP"}</p>
              </div>
              <Button tone="ghost" onClick={() => revokeSession(item.id)}>
                Revoke
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
