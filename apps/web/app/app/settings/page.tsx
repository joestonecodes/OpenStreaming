"use client";

import { FormEvent, useEffect, useState } from "react";

import { Button, Card, Field } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function SettingsPage() {
  const { session, refresh } = useSession();
  const [name, setName] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setName(session?.user?.name ?? "");
  }, [session?.user?.name]);

  const updateProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session?.csrfToken) {
      return;
    }

    await apiFetch("/auth/profile", {
      method: "PATCH",
      csrfToken: session.csrfToken,
      body: {
        name
      }
    });

    await refresh();
    setMessage("Profile updated.");
  };

  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.35em] text-frame/55">Profile settings</p>
      <form className="mt-6 max-w-xl space-y-4" onSubmit={updateProfile}>
        <Field label="Display name" value={name} onChange={(event) => setName(event.target.value)} />
        <Field label="Email" value={session?.user?.email ?? ""} disabled readOnly />
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
        <Button type="submit">Save changes</Button>
      </form>
    </Card>
  );
}
