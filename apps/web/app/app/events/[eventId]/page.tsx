"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { Button, Card, Field, Select, TextArea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import {
  type BroadcastEventDetailResponse,
  type BroadcastEventSummary,
  broadcastEventModeTone,
  broadcastEventStatusTone,
  formatEventEnum,
  fromLocalDateTimeInput,
  toLocalDateTimeInput
} from "@/lib/events";
import { type StudioSummary } from "@/lib/studio";
import { useSession } from "@/lib/session";

type Destination = {
  id: string;
  name: string;
  provider: string;
  rtmpUrl: string;
};

type Asset = {
  id: string;
  name: string;
  kind: string;
  contentType: string;
  status: string;
};

const statusOptions = ["DRAFT", "SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"] as const;

export default function EventDetailPage() {
  const params = useParams<{ eventId: string }>();
  const router = useRouter();
  const { activeWorkspaceId, session } = useSession();
  const eventId = typeof params.eventId === "string" ? params.eventId : "";
  const [detail, setDetail] = useState<BroadcastEventDetailResponse | null>(null);
  const [studios, setStudios] = useState<StudioSummary[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"LIVE_STUDIO" | "PRE_RECORDED">("LIVE_STUDIO");

  const load = async () => {
    if (!activeWorkspaceId || !eventId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [eventResponse, studioResponse, destinationResponse, assetResponse] = await Promise.all([
        apiFetch<BroadcastEventDetailResponse>(`/workspaces/${activeWorkspaceId}/events/${eventId}`),
        apiFetch<StudioSummary[]>(`/workspaces/${activeWorkspaceId}/studios`),
        apiFetch<Destination[]>(`/workspaces/${activeWorkspaceId}/destinations`),
        apiFetch<Asset[]>(`/workspaces/${activeWorkspaceId}/assets`)
      ]);
      setDetail(eventResponse);
      setStudios(studioResponse);
      setDestinations(destinationResponse);
      setAssets(assetResponse);
      setMode(eventResponse.event.mode);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load event.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId, eventId]);

  const imageAssets = useMemo(() => assets.filter((asset) => asset.contentType.startsWith("image/") && asset.status === "ready"), [assets]);
  const videoAssets = useMemo(() => assets.filter((asset) => asset.contentType.startsWith("video/") && asset.status === "ready"), [assets]);
  const readyAssets = useMemo(() => assets.filter((asset) => asset.status === "ready"), [assets]);
  const event = detail?.event ?? null;

  const updateEvent = async (submitEvent: FormEvent<HTMLFormElement>) => {
    submitEvent.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken || !event) {
      return;
    }

    const formElement = submitEvent.currentTarget;
    const form = new FormData(formElement);
    setBusy("save");
    setError(null);
    setNotice(null);

    try {
      const response = await apiFetch<{ event: BroadcastEventSummary }>(`/workspaces/${activeWorkspaceId}/events/${event.id}`, {
        method: "PATCH",
        csrfToken: session.csrfToken,
        body: {
          title: String(form.get("title") ?? ""),
          description: String(form.get("description") ?? "") || null,
          mode: String(form.get("mode") ?? event.mode),
          privacy: String(form.get("privacy") ?? event.privacy),
          studioId: String(form.get("studioId") ?? "") || null,
          scheduledFor: fromLocalDateTimeInput(String(form.get("scheduledFor") ?? "")),
          expectedDurationMin: Number(form.get("expectedDurationMin") || 0) || null,
          destinationIds: form.getAll("destinationIds").map(String),
          tags: String(form.get("tags") ?? "")
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean),
          thumbnailAssetId: String(form.get("thumbnailAssetId") ?? "") || null,
          prerecordedAssetId: String(form.get("prerecordedAssetId") ?? "") || null,
          countdownAssetId: String(form.get("countdownAssetId") ?? "") || null,
          recurrence: {
            frequency: "NONE",
            occurrences: 1
          },
          metadata: {
            countdownSeconds: Number(form.get("countdownSeconds") || 0) || null,
            trimStartSeconds: Number(form.get("trimStartSeconds") || 0) || null,
            trimEndSeconds: Number(form.get("trimEndSeconds") || 0) || null,
            registrationRequired: Boolean(form.get("registrationRequired")),
            notes: String(form.get("notes") ?? "") || null
          }
        }
      });

      setNotice(`Saved ${response.event.title}.`);
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update event.");
    } finally {
      setBusy(null);
    }
  };

  const updateStatus = async (status: (typeof statusOptions)[number]) => {
    if (!activeWorkspaceId || !session?.csrfToken || !event) {
      return;
    }

    setBusy(`status:${status}`);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/workspaces/${activeWorkspaceId}/events/${event.id}/status`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: { status }
      });
      setNotice(`Event moved to ${formatEventEnum(status)}.`);
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to update event status.");
    } finally {
      setBusy(null);
    }
  };

  const duplicateEvent = async () => {
    if (!activeWorkspaceId || !session?.csrfToken || !event) {
      return;
    }

    setBusy("duplicate");
    setError(null);
    setNotice(null);
    try {
      const response = await apiFetch<{ event: BroadcastEventSummary }>(`/workspaces/${activeWorkspaceId}/events/${event.id}/duplicate`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {}
      });
      router.push(`/app/events/${response.event.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to duplicate event.");
    } finally {
      setBusy(null);
    }
  };

  const deleteEvent = async () => {
    if (!activeWorkspaceId || !session?.csrfToken || !event || !window.confirm(`Delete ${event.title}?`)) {
      return;
    }

    setBusy("delete");
    setError(null);
    try {
      await apiFetch(`/workspaces/${activeWorkspaceId}/events/${event.id}`, {
        method: "DELETE",
        csrfToken: session.csrfToken
      });
      router.push("/app/events");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to delete event.");
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <Card>
        <p className="text-sm text-[var(--muted)]">Loading event workspace...</p>
      </Card>
    );
  }

  if (!event) {
    return (
      <Card>
        <p className="text-sm text-red-600">{error ?? "This event could not be loaded."}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${broadcastEventStatusTone(event.status)}`}>{formatEventEnum(event.status)}</span>
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${broadcastEventModeTone(event.mode)}`}>{formatEventEnum(event.mode)}</span>
            </div>
            <h1 className="mt-3 text-4xl font-semibold text-ink">{event.title}</h1>
            <p className="mt-3 max-w-3xl text-[var(--muted)]">{event.description ?? "No event description yet."}</p>
            <div className="mt-4 flex flex-wrap gap-3 text-sm text-[var(--muted)]">
              <span>{event.scheduledFor ? new Date(event.scheduledFor).toLocaleString() : "No scheduled start yet"}</span>
              <span>{event.destinationCount} destinations</span>
              <span>{event.privacy.toLowerCase()}</span>
              <span>{event.studioName ?? "No studio linked"}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {event.studioId ? (
              <Link href={`/app/studios/${event.studioId}/producer`}>
                <Button tone="secondary">Open producer</Button>
              </Link>
            ) : null}
            <Button tone="ghost" disabled={busy === "duplicate"} onClick={duplicateEvent}>
              Duplicate
            </Button>
            <Button tone="ghost" disabled={busy === "delete"} onClick={deleteEvent}>
              Delete
            </Button>
          </div>
        </div>
      </Card>

      {error ? (
        <Card>
          <p className="text-sm text-red-600">{error}</p>
        </Card>
      ) : null}

      {notice ? (
        <Card>
          <p className="text-sm text-emerald-700">{notice}</p>
        </Card>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Edit event</p>
          <form key={`${event.id}-${event.updatedAt}`} className="mt-6 space-y-4" onSubmit={updateEvent}>
            <Field label="Event title" name="title" defaultValue={event.title} required />
            <TextArea label="Description" name="description" defaultValue={event.description ?? ""} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Mode" name="mode" defaultValue={event.mode} onChange={(input) => setMode(input.target.value as "LIVE_STUDIO" | "PRE_RECORDED")}>
                <option value="LIVE_STUDIO">Live studio</option>
                <option value="PRE_RECORDED">Pre-recorded</option>
              </Select>
              <Select label="Privacy" name="privacy" defaultValue={event.privacy}>
                <option value="PUBLIC">Public</option>
                <option value="UNLISTED">Unlisted</option>
                <option value="PRIVATE">Private</option>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Scheduled time" name="scheduledFor" type="datetime-local" defaultValue={toLocalDateTimeInput(event.scheduledFor)} />
              <Field label="Expected duration (min)" name="expectedDurationMin" type="number" min={1} defaultValue={event.expectedDurationMin ?? 45} />
            </div>
            <Field label="Tags" name="tags" defaultValue={event.tags.join(", ")} />

            {mode === "LIVE_STUDIO" ? (
              <Select label="Studio" name="studioId" defaultValue={event.studioId ?? ""} required>
                <option value="">Choose a studio</option>
                {studios.map((studio) => (
                  <option key={studio.id} value={studio.id}>
                    {studio.name}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="space-y-4">
                <Select label="Pre-recorded source" name="prerecordedAssetId" defaultValue={event.assets.prerecorded?.id ?? ""} required>
                  <option value="">Choose a video asset</option>
                  {videoAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </Select>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Trim start (sec)"
                    name="trimStartSeconds"
                    type="number"
                    min={0}
                    defaultValue={String(event.metadata.trimStartSeconds ?? "")}
                  />
                  <Field
                    label="Trim end (sec)"
                    name="trimEndSeconds"
                    type="number"
                    min={0}
                    defaultValue={String(event.metadata.trimEndSeconds ?? "")}
                  />
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Thumbnail" name="thumbnailAssetId" defaultValue={event.assets.thumbnail?.id ?? ""}>
                <option value="">No thumbnail</option>
                {imageAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </Select>
              <Select label="Countdown media" name="countdownAssetId" defaultValue={event.assets.countdown?.id ?? ""}>
                <option value="">No countdown media</option>
                {readyAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Countdown seconds"
                name="countdownSeconds"
                type="number"
                min={0}
                defaultValue={String(event.metadata.countdownSeconds ?? "")}
              />
              <label className="flex items-center gap-3 rounded-3xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-ink">
                <input
                  name="registrationRequired"
                  type="checkbox"
                  defaultChecked={Boolean(event.metadata.registrationRequired)}
                  className="h-4 w-4 rounded border-[var(--border)]"
                />
                Require registration
              </label>
            </div>

            <label className="flex flex-col gap-2 text-sm text-[var(--muted)]">
              <span>Destinations</span>
              <div className="grid gap-2 rounded-3xl border border-[var(--border)] bg-white p-4">
                {destinations.length ? (
                  destinations.map((destination) => (
                    <label key={destination.id} className="flex items-center gap-3 text-sm text-ink">
                      <input
                        name="destinationIds"
                        type="checkbox"
                        value={destination.id}
                        defaultChecked={event.destinations.some((mapping) => mapping.destination.id === destination.id)}
                        className="h-4 w-4 rounded border-[var(--border)]"
                      />
                      <span>{destination.name}</span>
                      <span className="text-xs text-[var(--muted)]">{destination.provider.replaceAll("_", " ")}</span>
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-[var(--muted)]">Create destinations before mapping this event.</p>
                )}
              </div>
            </label>

            <TextArea label="Operator notes" name="notes" defaultValue={event.metadata.notes ?? ""} />
            <Button type="submit" disabled={busy === "save"}>
              {busy === "save" ? "Saving..." : "Save event"}
            </Button>
          </form>
        </Card>

        <div className="space-y-6">
          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">State controls</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {statusOptions.map((status) => (
                <Button key={status} tone={status === event.status ? "secondary" : "ghost"} disabled={busy === `status:${status}`} onClick={() => updateStatus(status)}>
                  {formatEventEnum(status)}
                </Button>
              ))}
            </div>
          </Card>

          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Assets and routing</p>
            <div className="mt-6 space-y-3 text-sm text-[var(--muted)]">
              <p>Thumbnail: {event.assets.thumbnail?.name ?? "None"}</p>
              <p>Pre-recorded source: {event.assets.prerecorded?.name ?? "None"}</p>
              <p>Countdown media: {event.assets.countdown?.name ?? "None"}</p>
              <p>Destinations: {event.destinations.map((mapping) => mapping.destination.name).join(", ") || "None"}</p>
            </div>
          </Card>

          <Card>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Series</p>
            <div className="mt-6 space-y-3">
              {detail?.seriesEvents.length ? (
                detail.seriesEvents.map((seriesEvent) => (
                  <Link key={seriesEvent.id} href={`/app/events/${seriesEvent.id}`} className="block rounded-3xl border border-[var(--border)] bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${broadcastEventStatusTone(seriesEvent.status)}`}>
                        {formatEventEnum(seriesEvent.status)}
                      </span>
                    </div>
                    <p className="mt-3 text-lg font-semibold text-ink">{seriesEvent.title}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {seriesEvent.scheduledFor ? new Date(seriesEvent.scheduledFor).toLocaleString() : "Draft"}
                    </p>
                  </Link>
                ))
              ) : (
                <p className="text-sm text-[var(--muted)]">This event is not part of a recurring series.</p>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
