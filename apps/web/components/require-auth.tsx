"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

import { useSession } from "@/lib/session";

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, session } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !session?.authenticated) {
      router.push("/login");
    }
  }, [loading, router, session]);

  if (loading) {
    return <div className="rounded-[28px] border border-[var(--border)] bg-white/70 p-10 text-center">Loading your workspace…</div>;
  }

  if (!session?.authenticated) {
    return null;
  }

  return <>{children}</>;
}
