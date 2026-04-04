"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Settings, Shield, Webhook, Users, Radio, KeyRound, HardDriveUpload, LayoutDashboard, ClipboardList, Sparkles, Building2, Clapperboard, CalendarRange } from "lucide-react";

import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Button } from "./ui";

const nav = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/app/studios", label: "Studios", icon: Clapperboard },
  { href: "/app/events", label: "Events", icon: CalendarRange },
  { href: "/app/workspaces", label: "Workspaces", icon: Building2 },
  { href: "/app/team", label: "Team", icon: Users },
  { href: "/app/destinations", label: "Destinations", icon: Radio },
  { href: "/app/assets", label: "Assets", icon: HardDriveUpload },
  { href: "/app/audit", label: "Audit", icon: ClipboardList },
  { href: "/app/api", label: "API Keys", icon: KeyRound },
  { href: "/app/webhooks", label: "Webhooks", icon: Webhook },
  { href: "/app/entitlements", label: "Entitlements", icon: Sparkles },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/app/security", label: "Security", icon: Shield }
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, activeWorkspaceId, setActiveWorkspaceId, refresh } = useSession();
  const isStudioStage = /^\/app\/studios\/[^/]+\/(stage|producer)/.test(pathname);

  const logout = async () => {
    if (!session?.csrfToken) {
      return;
    }

    await apiFetch("/auth/logout", {
      method: "POST",
      csrfToken: session.csrfToken
    });
    await refresh();
    router.push("/login");
  };

  const showAdmin = Boolean(session?.user?.isInstanceAdmin);

  if (isStudioStage) {
    return <div className="min-h-screen bg-[#0b0e13] text-white">{children}</div>;
  }

  return (
    <div className="min-h-screen px-4 py-6 md:px-6">
      <div className="mx-auto flex max-w-7xl gap-6">
        <aside className="hidden w-72 shrink-0 border border-[var(--border)] bg-frame p-5 text-white shadow-panel lg:block">
          <div className="mb-8">
            <p className="text-xs uppercase tracking-[0.3em] text-white/55">OpenStream</p>
            <h1 className="mt-3 text-3xl font-semibold">Control Room</h1>
            <p className="mt-2 text-sm text-white/65">Self-hosted studio operations without the SaaS lock-in.</p>
          </div>
          <div className="mb-6 border border-white/10 bg-white/6 p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-white/55">Active Workspace</p>
            <select
              className="mt-3 w-full border border-white/10 bg-black/20 px-3 py-3 text-sm text-white outline-none"
              value={activeWorkspaceId ?? ""}
              onChange={(event) => setActiveWorkspaceId(event.target.value)}
            >
              {session?.memberships?.map((membership) => (
                <option key={membership.workspaceId} value={membership.workspaceId} className="text-ink">
                  {membership.workspaceName}
                </option>
              ))}
            </select>
          </div>
          <nav className="space-y-1">
            {nav
              .concat(showAdmin ? [{ href: "/app/admin", label: "Admin", icon: Shield }] : [])
              .map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-3 border-l-2 px-4 py-3 text-sm transition ${
                      active ? "border-white bg-white text-frame" : "border-transparent text-white/72 hover:bg-white/6 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
          </nav>
          <div className="mt-8 border border-white/10 bg-black/15 p-4">
            <p className="text-sm font-medium">{session?.user?.name}</p>
            <p className="mt-1 text-xs text-white/60">{session?.user?.email}</p>
            <Button className="mt-4 w-full" tone="secondary" onClick={logout}>
              Sign out
            </Button>
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
