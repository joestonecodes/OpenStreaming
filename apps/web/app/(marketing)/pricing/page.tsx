"use client";

import { useEffect, useState } from "react";

import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui";

type PricingPayload = {
  instanceName: string;
  tiers: Record<string, Record<string, { enabled: boolean; limit: number | null }>>;
};

export default function PricingPage() {
  const [data, setData] = useState<PricingPayload | null>(null);

  useEffect(() => {
    void apiFetch<PricingPayload>("/public/pricing").then(setData);
  }, []);

  return (
    <main className="mx-auto max-w-7xl px-6 py-12">
      <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Pricing and Entitlements</p>
      <h1 className="mt-3 text-5xl font-semibold text-ink">Server-enforced feature tiers.</h1>
      <p className="mt-4 max-w-2xl text-lg text-[var(--muted)]">
        This page is driven directly from the entitlement policy config exposed by the API, not hardcoded frontend marketing copy.
      </p>
      <div className="mt-10 grid gap-6 lg:grid-cols-4">
        {data &&
          Object.entries(data.tiers).map(([tier, features]) => (
            <Card key={tier} className="space-y-4">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-frame/55">{tier}</p>
                <h2 className="mt-2 text-3xl font-semibold text-ink">{tier.charAt(0).toUpperCase() + tier.slice(1)}</h2>
              </div>
              <div className="space-y-3 text-sm text-[var(--muted)]">
                {Object.entries(features).map(([feature, value]) => (
                  <div key={feature} className="rounded-2xl border border-[var(--border)] bg-white p-3">
                    <p className="font-medium text-ink">{feature}</p>
                    <p className="mt-1">{value.enabled ? `Enabled${value.limit !== null ? ` · limit ${value.limit}` : ""}` : "Disabled"}</p>
                  </div>
                ))}
              </div>
            </Card>
          ))}
      </div>
    </main>
  );
}
