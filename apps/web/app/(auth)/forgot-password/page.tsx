"use client";

import { FormEvent, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await apiFetch("/auth/password/forgot", {
      method: "POST",
      body: { email: form.get("email") }
    });
    setMessage("If the account exists, a reset link has been sent.");
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">
      <Card className="w-full">
        <h1 className="text-4xl font-semibold text-ink">Reset password</h1>
        <form className="mt-8 space-y-4" onSubmit={onSubmit}>
          <Field label="Email" name="email" type="email" required />
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
          <Button className="w-full" type="submit">
            Send reset link
          </Button>
        </form>
      </Card>
    </main>
  );
}
