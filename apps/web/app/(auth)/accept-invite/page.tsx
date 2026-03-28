"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button, Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

function AcceptInviteContent() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const { session, refresh } = useSession();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const acceptInvite = async () => {
    if (!token || !session?.csrfToken) {
      setError("You must be signed in with a valid invitation token.");
      return;
    }

    try {
      const response = await apiFetch<{ workspace: { slug: string } }>("/invitations/accept", {
        method: "POST",
        csrfToken: session.csrfToken,
        body: { token }
      });
      await refresh();
      setMessage("Invitation accepted.");
      router.push("/app/workspaces");
      return response;
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to accept invite.");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">
      <Card className="w-full text-center">
        <h1 className="text-4xl font-semibold text-ink">Accept workspace invite</h1>
        <p className="mt-4 text-[var(--muted)]">
          {session?.authenticated
            ? "You are signed in. Accept the invitation to join the workspace."
            : "Sign in first, then return to this page to accept the invitation."}
        </p>
        {message ? <p className="mt-6 text-sm text-emerald-700">{message}</p> : null}
        {error ? <p className="mt-6 text-sm text-red-600">{error}</p> : null}
        {session?.authenticated ? (
          <Button className="mt-8" onClick={acceptInvite}>
            Accept invitation
          </Button>
        ) : null}
      </Card>
    </main>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">Loading…</main>}>
      <AcceptInviteContent />
    </Suspense>
  );
}
