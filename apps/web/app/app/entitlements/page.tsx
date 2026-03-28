"use client";

import { useEffect, useState } from "react";

import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Entitlements = Record<string, { enabled: boolean; limit: number | null }>;

export default function EntitlementsPage() {
  const { activeWorkspaceId, session } = useSession();
  const [entitlements, setEntitlements] = useState<Entitlements>({});

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const data = await apiFetch<Entitlements>(`/workspaces/${activeWorkspaceId}/entitlements`);
    setEntitlements(data);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const save = async (featureKey: string) => {
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const value = entitlements[featureKey];
    if (!value) {
      return;
    }
    await apiFetch(`/workspaces/${activeWorkspaceId}/entitlements`, {
      method: "PATCH",
      csrfToken: session.csrfToken,
      body: {
        featureKey,
        enabled: value.enabled,
        limitValue: value.limit
      }
    });
    await load();
  };

  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Entitlements</p>
      <div className="mt-6 space-y-4">
        {Object.entries(entitlements).map(([featureKey, value]) => (
          <div key={featureKey} className="grid gap-4 rounded-3xl border border-[var(--border)] bg-white p-4 md:grid-cols-[1.4fr_0.7fr_0.4fr] md:items-center">
            <div>
              <p className="font-medium text-ink">{featureKey}</p>
            </div>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  checked={value.enabled}
                  type="checkbox"
                  onChange={(event) =>
                    setEntitlements((current) => {
                      const currentValue = current[featureKey];
                      if (!currentValue) {
                        return current;
                      }

                      return {
                        ...current,
                        [featureKey]: {
                          ...currentValue,
                          enabled: event.target.checked
                        }
                      };
                    })
                  }
                />
                Enabled
              </label>
              <input
                className="w-28 rounded-2xl border border-[var(--border)] px-3 py-2 text-sm"
                value={value.limit ?? ""}
                onChange={(event) =>
                  setEntitlements((current) => {
                    const currentValue = current[featureKey];
                    if (!currentValue) {
                      return current;
                    }

                    return {
                      ...current,
                      [featureKey]: {
                        ...currentValue,
                        limit: event.target.value ? Number(event.target.value) : null
                      }
                    };
                  })
                }
              />
            </div>
            <Button onClick={() => save(featureKey)}>Save</Button>
          </div>
        ))}
      </div>
    </Card>
  );
}
