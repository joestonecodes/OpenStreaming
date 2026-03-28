"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Card } from "@/components/ui";
import { apiFetch } from "@/lib/api";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [message, setMessage] = useState("Verifying your email…");

  useEffect(() => {
    if (!token) {
      setMessage("Missing verification token.");
      return;
    }

    void apiFetch("/auth/verify-email/consume", {
      method: "POST",
      body: { token }
    })
      .then(() => setMessage("Email verified. You can sign in now."))
      .catch((error: Error) => setMessage(error.message));
  }, [token]);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">
      <Card className="w-full text-center">
        <h1 className="text-4xl font-semibold text-ink">Verify email</h1>
        <p className="mt-6 text-lg text-[var(--muted)]">{message}</p>
      </Card>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">Loading…</main>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
