import Link from "next/link";

export default function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col px-6 py-8">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.4em] text-frame/55">OpenStream</p>
          <h1 className="mt-2 text-2xl font-semibold text-frame">Self-hosted live production.</h1>
        </div>
        <div className="flex gap-3">
          <Link href="/pricing" className="rounded-full border border-frame/10 px-4 py-2 text-sm text-frame transition hover:bg-white/70">
            Pricing
          </Link>
          <Link href="/login" className="rounded-full bg-frame px-4 py-2 text-sm text-white transition hover:opacity-90">
            Sign in
          </Link>
        </div>
      </header>
      <section className="grid flex-1 items-center gap-12 py-20 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <div className="inline-flex rounded-full bg-white/70 px-4 py-2 text-sm text-frame shadow-panel">
            Studio guests, RTMP destinations, workspaces, audit trails, API keys, and operator health checks.
          </div>
          <h2 className="mt-8 max-w-4xl text-6xl font-semibold leading-[1.02] text-ink">
            Broadcast-grade creator tooling without handing your production stack to a black box.
          </h2>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-[var(--muted)]">
            OpenStream is built for teams that want real ownership: self-hosted infrastructure, first-party auth,
            workspace roles, encrypted RTMP destinations, asset storage, webhooks, and an open path toward a full browser studio.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link href="/register" className="rounded-full bg-signal px-6 py-3 text-sm font-medium text-white shadow-panel transition hover:opacity-90">
              Create your instance account
            </Link>
            <Link href="/pricing" className="rounded-full border border-frame/10 px-6 py-3 text-sm font-medium text-frame transition hover:bg-white/70">
              Compare entitlements
            </Link>
          </div>
        </div>
        <div className="rounded-[36px] border border-frame/10 bg-frame p-6 text-white shadow-panel">
          <p className="text-xs uppercase tracking-[0.3em] text-white/55">Foundation Slice</p>
          <div className="mt-6 grid gap-4">
            {[
              "Email verification, password reset, and revocable sessions",
              "Workspace creation, invites, custom roles, and audit logs",
              "Custom RTMP destination storage and connection tests",
              "MinIO-backed asset upload, download, and deletion",
              "Workspace API keys, personal tokens, and webhook delivery"
            ].map((item) => (
              <div key={item} className="rounded-3xl border border-white/10 bg-white/6 p-4 text-sm leading-6 text-white/80">
                {item}
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
