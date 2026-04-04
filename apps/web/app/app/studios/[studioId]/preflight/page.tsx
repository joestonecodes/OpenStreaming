"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { StudioMediaPreflight } from "@/components/studio-media-preflight";
import { Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { mergeMediaPreferences, parseMediaPreferences, type MediaPreferences } from "@/lib/media";
import { useSession } from "@/lib/session";
import type { StudioSnapshot } from "@/lib/studio";

export default function StudioPreflightPage() {
  const params = useParams<{ studioId: string }>();
  const router = useRouter();
  const studioId = typeof params.studioId === "string" ? params.studioId : "";
  const { activeWorkspaceId, refresh, session } = useSession();
  const [snapshot, setSnapshot] = useState<StudioSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!studioId || !session?.memberships?.length) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const workspaceIds = [activeWorkspaceId, ...session.memberships.map((membership) => membership.workspaceId)].filter(
      (value, index, values): value is string => Boolean(value) && values.indexOf(value) === index
    );

    void (async () => {
      for (const workspaceId of workspaceIds) {
        try {
          const response = await apiFetch<StudioSnapshot>(`/workspaces/${workspaceId}/studios/${studioId}`);
          setSnapshot(response);
          setLoading(false);
          return;
        } catch {
          continue;
        }
      }

      setError("Studio not found in any workspace you can manage.");
      setLoading(false);
    })();
  }, [activeWorkspaceId, session?.memberships, studioId]);

  const saveMediaPreferences = async (nextPreferences: MediaPreferences) => {
    if (!session?.csrfToken || !session.user) {
      return;
    }

    await apiFetch("/auth/profile", {
      method: "PATCH",
      csrfToken: session.csrfToken,
      body: {
        name: session.user.name,
        preferences: mergeMediaPreferences(session.user.preferences, nextPreferences)
      }
    });

    await refresh();
  };

  if (loading) {
    return (
      <Card>
        <p className="text-sm text-[var(--muted)]">Loading studio preflight...</p>
      </Card>
    );
  }

  if (!snapshot) {
    return (
      <Card>
        <p className="text-sm text-red-600">{error ?? "This studio could not be loaded."}</p>
      </Card>
    );
  }

  return (
    <StudioMediaPreflight
      continueLabel="Enter studio"
      description="Check your devices once, then go straight into the studio with your camera and microphone ready."
      initialPreferences={parseMediaPreferences(session?.user?.preferences)}
      onContinue={() => router.push(`/app/studios/${studioId}/producer?autojoin=1`)}
      onPreferencesChange={saveMediaPreferences}
      title={`${snapshot.studio.name} preflight`}
    />
  );
}
