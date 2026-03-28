"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";

export default function RegisterPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    setError(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);

    try {
      await apiFetch("/auth/register", {
        method: "POST",
        body: {
          name: form.get("name"),
          email: form.get("email"),
          password: form.get("password")
        }
      });
      setMessage("Account created. Check Mailpit or your SMTP inbox for the verification link.");
      formElement.reset();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to register.");
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-xl items-center px-6 py-10">
      <Card className="w-full">
        <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Create your account</p>
        <h1 className="mt-3 text-4xl font-semibold text-ink">Open your instance.</h1>
        <form className="mt-8 space-y-4" onSubmit={onSubmit}>
          <Field label="Full name" name="name" required />
          <Field label="Email" name="email" type="email" required />
          <Field label="Password" name="password" type="password" minLength={8} required />
          {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button className="w-full" type="submit">
            Create account
          </Button>
        </form>
        <div className="mt-6 text-sm text-[var(--muted)]">
          Already have an account? <Link href="/login">Sign in</Link>
        </div>
      </Card>
    </main>
  );
}
