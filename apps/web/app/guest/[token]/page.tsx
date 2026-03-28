"use client";

import { useParams, useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";

type InviteDetails = {
  invite: {
    expiresAt: string;
    label: string | null;
    role: string;
  };
  studio: {
    description: string | null;
    id: string;
    name: string;
    status: string;
  };
  workspace: {
    id: string;
    name: string;
  };
};

export default function GuestJoinPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = typeof params.token === "string" ? params.token : "";
  const [details, setDetails] = useState<InviteDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    void apiFetch<InviteDetails>(`/guest-invites/${token}`)
      .then((response) => setDetails(response))
      .catch((requestError) => setError(requestError instanceof Error ? requestError.message : "Unable to load guest link."))
      .finally(() => setLoading(false));
  }, [token]);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setJoining(true);
    setError(null);

    try {
      const response = await apiFetch<{ guestAccessToken: string; participant: { id: string } }>(`/guest-invites/${token}/join`, {
        method: "POST",
        body: {
          displayName: form.get("displayName")
        }
      });

      window.sessionStorage.setItem(`openstream.guest.${response.participant.id}`, response.guestAccessToken);
      router.push(`/guest/${token}/preflight?participantId=${response.participant.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to join studio.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-center px-6 py-12">
      <div className="grid w-full gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">OpenStream guest invite</p>
          <h1 className="mt-3 text-4xl font-semibold text-ink">{details?.studio.name ?? "Join the studio"}</h1>
          <p className="mt-4 max-w-2xl text-[var(--muted)]">
            {details?.studio.description ??
              "Enter your display name, run a quick device check, and then move into the greenroom while the host manages backstage and on-air placement."}
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Workspace</p>
              <p className="mt-2 text-lg font-semibold text-ink">{details?.workspace.name ?? "Loading"}</p>
            </div>
            <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Role</p>
              <p className="mt-2 text-lg font-semibold text-ink">{details?.invite.role ?? "Guest"}</p>
            </div>
            <div className="rounded-3xl border border-[var(--border)] bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-frame/55">Expires</p>
              <p className="mt-2 text-lg font-semibold text-ink">{details ? new Date(details.invite.expiresAt).toLocaleString() : "Loading"}</p>
            </div>
          </div>
        </Card>
        <Card>
          <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Guest join</p>
          {loading ? <p className="mt-6 text-sm text-[var(--muted)]">Loading studio link...</p> : null}
          {!loading ? (
            <form className="mt-6 space-y-4" onSubmit={onSubmit}>
              <Field defaultValue={details?.invite.label ?? ""} label="Display name" name="displayName" placeholder="Your on-air name" required />
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
              <Button disabled={joining || !details} type="submit">
                {joining ? "Starting device check..." : "Continue to device check"}
              </Button>
            </form>
          ) : null}
        </Card>
      </div>
    </main>
  );
}
