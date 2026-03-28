"use client";

import { useEffect, useState } from "react";

import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Asset = {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
};

export default function AssetsPage() {
  const { activeWorkspaceId, session } = useSession();
  const [assets, setAssets] = useState<Asset[]>([]);

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const data = await apiFetch<Asset[]>(`/workspaces/${activeWorkspaceId}/assets`);
    setAssets(data);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const uploadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file || !activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const upload = await apiFetch<{ asset: { id: string }; uploadUrl: string }>(
      `/workspaces/${activeWorkspaceId}/assets/request-upload`,
      {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {
          name: file.name,
          kind: "generic",
          contentType: file.type || "application/octet-stream",
          sizeBytes: file.size
        }
      }
    );

    await fetch(upload.uploadUrl, {
      method: "PUT",
      headers: {
        "content-type": file.type || "application/octet-stream"
      },
      body: file
    });

    await apiFetch(`/workspaces/${activeWorkspaceId}/assets/${upload.asset.id}/complete`, {
      method: "POST",
      csrfToken: session.csrfToken
    });

    await load();
  };

  const downloadAsset = async (assetId: string) => {
    if (!activeWorkspaceId) {
      return;
    }

    const response = await apiFetch<{ url: string }>(`/workspaces/${activeWorkspaceId}/assets/${assetId}/download`);
    window.open(response.url, "_blank", "noopener,noreferrer");
  };

  const deleteAsset = async (assetId: string) => {
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    await apiFetch(`/workspaces/${activeWorkspaceId}/assets/${assetId}`, {
      method: "DELETE",
      csrfToken: session.csrfToken
    });
    await load();
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Asset Library</p>
            <h1 className="mt-3 text-3xl font-semibold text-ink">MinIO-backed media files</h1>
          </div>
          <label className="rounded-full bg-signal px-4 py-2 text-sm font-medium text-white">
            Upload file
            <input className="hidden" type="file" onChange={uploadFile} />
          </label>
        </div>
      </Card>
      <Card>
        <div className="space-y-4">
          {assets.map((asset) => (
            <div key={asset.id} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-white p-4">
              <div>
                <p className="font-medium text-ink">{asset.name}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">
                  {asset.contentType} · {(asset.sizeBytes / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
              <div className="flex gap-2">
                <Button tone="ghost" onClick={() => downloadAsset(asset.id)}>
                  Download
                </Button>
                <Button tone="ghost" onClick={() => deleteAsset(asset.id)}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
