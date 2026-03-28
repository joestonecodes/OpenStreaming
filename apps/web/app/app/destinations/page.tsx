"use client";

import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

type Destination = {
  id: string;
  name: string;
  rtmpUrl: string;
  provider: string;
};

export default function DestinationsPage() {
  const { activeWorkspaceId, session } = useSession();
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [testResult, setTestResult] = useState<string | null>(null);

  const load = async () => {
    if (!activeWorkspaceId) {
      return;
    }

    const data = await apiFetch<Destination[]>(`/workspaces/${activeWorkspaceId}/destinations`);
    setDestinations(data);
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const createDestination = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    await apiFetch(`/workspaces/${activeWorkspaceId}/destinations`, {
      method: "POST",
      csrfToken: session.csrfToken,
      body: {
        name: form.get("name"),
        rtmpUrl: form.get("rtmpUrl"),
        streamKey: form.get("streamKey"),
        retryPolicy: {
          maxAttempts: Number(form.get("maxAttempts")),
          backoffMs: Number(form.get("backoffMs"))
        }
      }
    });
    formElement.reset();
    await load();
  };

  const testDestination = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const response = await apiFetch<{ result: { latencyMs: number } }>(`/workspaces/${activeWorkspaceId}/destinations/test`, {
      method: "POST",
      body: {
        rtmpUrl: form.get("testRtmpUrl")
      }
    });
    setTestResult(`Connection succeeded in ${response.result.latencyMs}ms.`);
  };

  const deleteDestination = async (destinationId: string) => {
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    await apiFetch(`/workspaces/${activeWorkspaceId}/destinations/${destinationId}`, {
      method: "DELETE",
      csrfToken: session.csrfToken
    });
    await load();
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <Card>
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Destinations</p>
        <div className="mt-6 space-y-4">
          {destinations.map((destination) => (
            <div key={destination.id} className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border)] bg-white p-4">
              <div>
                <h2 className="text-xl font-semibold text-ink">{destination.name}</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{destination.rtmpUrl}</p>
              </div>
              <Button tone="ghost" onClick={() => deleteDestination(destination.id)}>
                Delete
              </Button>
            </div>
          ))}
        </div>
      </Card>
      <div className="space-y-6">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Add custom RTMP</p>
          <form className="mt-6 space-y-4" onSubmit={createDestination}>
            <Field label="Friendly name" name="name" required />
            <Field label="RTMP or RTMPS URL" name="rtmpUrl" placeholder="rtmps://live.example.com/app" required />
            <Field label="Stream key" name="streamKey" type="password" required />
            <Field label="Retry attempts" name="maxAttempts" type="number" defaultValue={3} required />
            <Field label="Backoff milliseconds" name="backoffMs" type="number" defaultValue={1500} required />
            <Button type="submit">Save destination</Button>
          </form>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Connection test</p>
          <form className="mt-6 space-y-4" onSubmit={testDestination}>
            <Field label="RTMP URL" name="testRtmpUrl" placeholder="rtmps://live.example.com/app" required />
            {testResult ? <p className="text-sm text-emerald-700">{testResult}</p> : null}
            <Button type="submit">Run test</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
