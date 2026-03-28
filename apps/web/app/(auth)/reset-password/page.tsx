"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) {
      setError("Missing reset token.");
      return;
    }

    const form = new FormData(event.currentTarget);

    try {
      await apiFetch("/auth/password/reset", {
        method: "POST",
        body: {
          token,
          password: form.get("password")
        }
      });
      setMessage("Password updated. You can sign in now.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to reset password.");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">
      <Card className="w-full">
        <h1 className="text-4xl font-semibold text-ink">Choose a new password</h1>
        <form className="mt-8 space-y-4" onSubmit={onSubmit}>
          <Field label="New password" name="password" type="password" minLength={8} required />
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button className="w-full" type="submit">
            Save password
          </Button>
        </form>
      </Card>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">Loading…</main>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
