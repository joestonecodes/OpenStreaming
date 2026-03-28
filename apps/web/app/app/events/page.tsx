"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";

import { Button, Card, Field, Select, TextArea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import {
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

const recurrenceOptions = ["NONE", "DAILY", "WEEKLY", "MONTHLY"] as const;

export default function EventsPage() {
  const { activeWorkspaceId, session } = useSession();
  const [events, setEvents] = useState<BroadcastEventSummary[]>([]);
  const [studios, setStudios] = useState<StudioSummary[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createMode, setCreateMode] = useState<"LIVE_STUDIO" | "PRE_RECORDED">("LIVE_STUDIO");
  const [recurrence, setRecurrence] = useState<(typeof recurrenceOptions)[number]>("NONE");
  const [monthCursor, setMonthCursor] = useState(() => new Date());

  const load = async () => {
    if (!activeWorkspaceId) {
      setEvents([]);
      setStudios([]);
      setDestinations([]);
      setAssets([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [eventResponse, studioResponse, destinationResponse, assetResponse] = await Promise.all([
        apiFetch<BroadcastEventSummary[]>(`/workspaces/${activeWorkspaceId}/events`),
        apiFetch<StudioSummary[]>(`/workspaces/${activeWorkspaceId}/studios`),
        apiFetch<Destination[]>(`/workspaces/${activeWorkspaceId}/destinations`),
        apiFetch<Asset[]>(`/workspaces/${activeWorkspaceId}/assets`)
      ]);
      setEvents(eventResponse);
      setStudios(studioResponse);
      setDestinations(destinationResponse);
      setAssets(assetResponse);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load events.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [activeWorkspaceId]);

  const videoAssets = useMemo(() => assets.filter((asset) => asset.contentType.startsWith("video/") && asset.status === "ready"), [assets]);
  const imageAssets = useMemo(() => assets.filter((asset) => asset.contentType.startsWith("image/") && asset.status === "ready"), [assets]);
  const readyAssets = useMemo(() => assets.filter((asset) => asset.status === "ready"), [assets]);

  const upcomingEvents = useMemo(
    () =>
      [...events]
        .filter((event) => event.status === "SCHEDULED" || event.status === "LIVE")
        .sort((left, right) => (left.scheduledFor ?? "").localeCompare(right.scheduledFor ?? "")),
    [events]
  );
  const draftEvents = useMemo(
    () => [...events].filter((event) => event.status === "DRAFT").sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [events]
  );
  const completedEvents = useMemo(
    () =>
      [...events]
        .filter((event) => event.status === "COMPLETED" || event.status === "CANCELLED")
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    [events]
  );

  const calendarDays = useMemo(() => buildCalendarDays(monthCursor, events), [monthCursor, events]);

  const createEvent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeWorkspaceId || !session?.csrfToken) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      const response = await apiFetch<{ events: BroadcastEventSummary[] }>(`/workspaces/${activeWorkspaceId}/events`, {
        method: "POST",
        csrfToken: session.csrfToken,
        body: {
          title: String(form.get("title") ?? ""),
          description: String(form.get("description") ?? "") || null,
          mode: String(form.get("mode") ?? "LIVE_STUDIO"),
          privacy: String(form.get("privacy") ?? "UNLISTED"),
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
            frequency: String(form.get("recurrence") ?? "NONE"),
            occurrences: Number(form.get("occurrences") || 1)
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

      setNotice(
        response.events.length > 1
          ? `Scheduled ${response.events.length} events in the recurring series.`
          : `Created ${response.events[0]?.title ?? "event"}.`
      );
      formElement.reset();
      setCreateMode("LIVE_STUDIO");
      setRecurrence("NONE");
      await load();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create event.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Event Scheduler</p>
            <h1 className="mt-3 text-4xl font-semibold text-ink">Schedule live shows and pre-recorded drops</h1>
            <p className="mt-3 max-w-3xl text-[var(--muted)]">
              Plan destinations, attach thumbnails and countdown media, generate recurring series, and move from draft to go-live without leaving the workspace.
            </p>
          </div>
          <div className="rounded-3xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-[var(--muted)]">
            {upcomingEvents.length} upcoming
          </div>
        </div>
      </Card>

      {!activeWorkspaceId ? (
        <Card>
          <p className="text-sm text-[var(--muted)]">Choose an active workspace to schedule events.</p>
        </Card>
      ) : null}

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

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Calendar</p>
              <h2 className="mt-3 text-2xl font-semibold text-ink">
                {monthCursor.toLocaleString(undefined, { month: "long", year: "numeric" })}
              </h2>
            </div>
            <div className="flex gap-2">
              <Button tone="ghost" onClick={() => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}>
                Previous
              </Button>
              <Button tone="ghost" onClick={() => setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}>
                Next
              </Button>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-7 gap-3 text-xs uppercase tracking-[0.2em] text-frame/45">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="px-2">
                {day}
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-7 gap-3">
            {calendarDays.map((day) => (
              <div
                key={day.dateKey}
                className={`min-h-32 rounded-3xl border px-3 py-3 ${
                  day.inMonth ? "border-[var(--border)] bg-white" : "border-transparent bg-white/50"
                }`}
              >
                <p className={`text-sm font-medium ${day.inMonth ? "text-ink" : "text-frame/40"}`}>{day.dayNumber}</p>
                <div className="mt-2 space-y-2">
                  {day.events.slice(0, 3).map((event) => (
                    <Link
                      key={event.id}
                      href={`/app/events/${event.id}`}
                      className={`block rounded-2xl px-3 py-2 text-xs font-medium ${broadcastEventStatusTone(event.status)}`}
                    >
                      <span className="block truncate">{event.title}</span>
                      <span className="mt-1 block truncate opacity-80">
                        {event.scheduledFor ? new Date(event.scheduledFor).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "Draft"}
                      </span>
                    </Link>
                  ))}
                  {day.events.length > 3 ? <p className="text-xs text-[var(--muted)]">+{day.events.length - 3} more</p> : null}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create event</p>
          <form className="mt-6 space-y-4" onSubmit={createEvent}>
            <Field label="Event title" name="title" placeholder="Weekly Creator Roundtable" required />
            <TextArea label="Description" name="description" placeholder="Run of show, talking points, CTA, and guest notes." />
            <Select
              label="Event mode"
              name="mode"
              defaultValue={createMode}
              onChange={(input) => setCreateMode(input.target.value as "LIVE_STUDIO" | "PRE_RECORDED")}
            >
              <option value="LIVE_STUDIO">Live studio</option>
              <option value="PRE_RECORDED">Pre-recorded</option>
            </Select>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Privacy" name="privacy" defaultValue="UNLISTED">
                <option value="PUBLIC">Public</option>
                <option value="UNLISTED">Unlisted</option>
                <option value="PRIVATE">Private</option>
              </Select>
              <Field label="Scheduled time" name="scheduledFor" type="datetime-local" defaultValue={toLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000).toISOString())} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Expected duration (min)" name="expectedDurationMin" type="number" defaultValue={45} min={1} />
              <Field label="Tags" name="tags" placeholder="podcast, community, launch" />
            </div>

            {createMode === "LIVE_STUDIO" ? (
              <Select label="Studio" name="studioId" required>
                <option value="">Choose a studio</option>
                {studios.map((studio) => (
                  <option key={studio.id} value={studio.id}>
                    {studio.name}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="space-y-4">
                <Select label="Pre-recorded source" name="prerecordedAssetId" required>
                  <option value="">Choose a video asset</option>
                  {videoAssets.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </Select>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Trim start (sec)" name="trimStartSeconds" type="number" min={0} />
                  <Field label="Trim end (sec)" name="trimEndSeconds" type="number" min={0} />
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Thumbnail" name="thumbnailAssetId">
                <option value="">No thumbnail</option>
                {imageAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </Select>
              <Select label="Countdown media" name="countdownAssetId">
                <option value="">No countdown media</option>
                {readyAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Recurrence" name="recurrence" defaultValue={recurrence} onChange={(input) => setRecurrence(input.target.value as (typeof recurrenceOptions)[number])}>
                {recurrenceOptions.map((option) => (
                  <option key={option} value={option}>
                    {formatEventEnum(option)}
                  </option>
                ))}
              </Select>
              <Field label="Occurrences" name="occurrences" type="number" min={1} max={24} defaultValue={recurrence === "NONE" ? 1 : 4} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Countdown seconds" name="countdownSeconds" type="number" min={0} />
              <label className="flex items-center gap-3 rounded-3xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-ink">
                <input name="registrationRequired" type="checkbox" className="h-4 w-4 rounded border-[var(--border)]" />
                Require registration
              </label>
            </div>

            <label className="flex flex-col gap-2 text-sm text-[var(--muted)]">
              <span>Destinations</span>
              <div className="grid gap-2 rounded-3xl border border-[var(--border)] bg-white p-4">
                {destinations.length ? (
                  destinations.map((destination) => (
                    <label key={destination.id} className="flex items-center gap-3 text-sm text-ink">
                      <input name="destinationIds" type="checkbox" value={destination.id} className="h-4 w-4 rounded border-[var(--border)]" />
                      <span>{destination.name}</span>
                      <span className="text-xs text-[var(--muted)]">{destination.provider.replaceAll("_", " ")}</span>
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-[var(--muted)]">Create destinations before mapping this event.</p>
                )}
              </div>
            </label>

            <TextArea label="Operator notes" name="notes" placeholder="Guest check-in at T-15, intro stinger first, then split-screen scene." />
            <Button type="submit" disabled={busy || loading}>
              {busy ? "Creating..." : "Create event"}
            </Button>
          </form>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <EventColumn title="Upcoming" items={upcomingEvents} />
        <EventColumn title="Drafts" items={draftEvents} />
        <EventColumn title="Completed" items={completedEvents} />
      </div>
    </div>
  );
}

function EventColumn({ items, title }: { items: BroadcastEventSummary[]; title: string }) {
  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.35em] text-frame/55">{title}</p>
      <div className="mt-6 space-y-4">
        {items.length ? (
          items.map((event) => (
            <Link key={event.id} href={`/app/events/${event.id}`} className="block rounded-3xl border border-[var(--border)] bg-white p-4 transition hover:border-frame/30">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${broadcastEventStatusTone(event.status)}`}>{formatEventEnum(event.status)}</span>
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${broadcastEventModeTone(event.mode)}`}>{formatEventEnum(event.mode)}</span>
              </div>
              <h3 className="mt-3 text-xl font-semibold text-ink">{event.title}</h3>
              <p className="mt-2 text-sm text-[var(--muted)]">{event.description ?? "No event description yet."}</p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs text-[var(--muted)]">
                <span>{event.scheduledFor ? new Date(event.scheduledFor).toLocaleString() : "No start time"}</span>
                <span>{event.destinationCount} destinations</span>
                <span>{event.studioName ?? "No studio linked"}</span>
              </div>
            </Link>
          ))
        ) : (
          <p className="text-sm text-[var(--muted)]">No events in this section yet.</p>
        )}
      </div>
    </Card>
  );
}

function buildCalendarDays(monthCursor: Date, events: BroadcastEventSummary[]) {
  const currentMonthStart = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
  const gridStart = new Date(currentMonthStart);
  gridStart.setDate(1 - currentMonthStart.getDay());
  const keyedEvents = new Map<string, BroadcastEventSummary[]>();

  for (const event of events) {
    if (!event.scheduledFor) {
      continue;
    }

    const dateKey = event.scheduledFor.slice(0, 10);
    const current = keyedEvents.get(dateKey) ?? [];
    current.push(event);
    keyedEvents.set(dateKey, current);
  }

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    const dateKey = date.toISOString().slice(0, 10);

    return {
      dateKey,
      dayNumber: date.getDate(),
      inMonth: date.getMonth() === monthCursor.getMonth(),
      events: (keyedEvents.get(dateKey) ?? []).sort((left, right) => (left.scheduledFor ?? "").localeCompare(right.scheduledFor ?? ""))
    };
  });
}
