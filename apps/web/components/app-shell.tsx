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
    return <div className="studio-page">{children}</div>;
  }

  return (
    <div className="studio-page-alt px-4 py-6 md:px-6">
      <div className="mx-auto flex max-w-7xl gap-6">
        <aside className="paper-panel hidden w-72 shrink-0 p-5 lg:block">
          <div className="mb-8">
            <p className="paper-kicker">OpenStream</p>
            <h1 className="mt-3 text-[32px] font-bold tracking-[-0.75px] text-[var(--text)]">Control Room</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">Self-hosted studio operations without the SaaS lock-in.</p>
          </div>
          <div className="mb-6 rounded-[12px] border border-[var(--line)] bg-[var(--surface-muted)] p-4">
            <p className="paper-kicker">Active Workspace</p>
            <select
              className="mt-3 w-full rounded-[4px] border border-[var(--line)] bg-[var(--surface)] px-3 py-3 text-sm text-[var(--text)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[rgba(9,127,232,0.12)]"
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
                    className={`flex items-center gap-3 rounded-[8px] border px-4 py-3 text-sm transition ${
                      active
                        ? "border-[rgba(0,117,222,0.14)] bg-[var(--accent-tint)] text-[var(--accent-soft)]"
                        : "border-transparent text-[var(--muted)] hover:border-[var(--line)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
          </nav>
          <div className="mt-8 rounded-[12px] border border-[var(--line)] bg-[var(--surface-muted)] p-4">
            <p className="text-sm font-semibold text-[var(--text)]">{session?.user?.name}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{session?.user?.email}</p>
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
