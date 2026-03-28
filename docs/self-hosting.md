# Self-Hosting OpenStream

## Default local deployment

1. Copy `.env.example` to `.env`
2. Ensure Docker Desktop and Node.js 22+ are installed
3. Install dependencies with `node_modules\.bin\pnpm install` or `pnpm install`
4. Generate Prisma client with `node_modules\.bin\pnpm --filter @openstream/api prisma generate`
5. Run `docker compose up --build`
6. In a second terminal, seed demo data with `docker compose exec api pnpm --filter @openstream/api seed`
7. Open `http://localhost:3000`

The default stack starts:

- Next.js web app on port `3000`
- Fastify API on port `4000`
- LiveKit signaling on port `7880`
- LiveKit ICE TCP fallback on port `7881`
- LiveKit ICE UDP on port `7882/udp`
- PostgreSQL on the internal Compose network
- Redis on the internal Compose network
- MinIO API on port `19000` and MinIO console on port `19001`
- Mailpit web UI on port `18025`

## LiveKit defaults

- The default local config mounts `ops/livekit/livekit.yaml`
- `.env.example` ships `LIVEKIT_API_KEY=devkey` and a long development secret for local development only
- The API talks to LiveKit through `LIVEKIT_API_URL`
- Browser clients connect through `LIVEKIT_WS_URL`
- On Docker Desktop for Windows and macOS, set `LIVEKIT_NODE_IP` and `LIVEKIT_WS_URL` to the host LAN IP, not `127.0.0.1`
- On this workstation the working local values are `LIVEKIT_NODE_IP=192.168.1.5` and `LIVEKIT_WS_URL=ws://192.168.1.5:7880`

Why this matters:

- LiveKit must advertise a media endpoint that the browser can reach for ICE negotiation
- In local Docker Desktop setups, `127.0.0.1` can work for signaling but still fail media transport with `could not establish PC connection`
- LiveKit documents that self-hosted connectivity prefers directly reachable transport addresses, and TURN is the next step for harder NAT or firewall cases

For a remote single-node deployment, update these values before first launch:

- Set `LIVEKIT_NODE_IP` to a LAN or public IP address reachable by browsers
- Set `LIVEKIT_WS_URL` to `wss://your-livekit-hostname`
- Run the stack behind TLS and publish the LiveKit ports through your reverse-proxy or host firewall policy

## First-run notes

- The API container applies Prisma migrations automatically on startup
- Mailpit receives verification and reset emails at `http://localhost:18025`
- MinIO console is available at `http://localhost:19001`
- `http://localhost:4000/health/ready` verifies database, storage, Redis visibility, and LiveKit reachability
- If studio entry fails with a WebRTC or PC connection error, verify that `LIVEKIT_NODE_IP` and `LIVEKIT_WS_URL` point at a browser-reachable address instead of `127.0.0.1`
- Demo credentials after seeding:
  `demo@openstream.local` / `openstream123!`
- The seed creates a reusable demo studio named `Weekly Control Room` with default scenes and a sample guest waiting in greenroom
- The seed creates an upcoming event (`Friday Creator Q&A`) and a draft event (`Podcast Roundtable Draft`) in the demo workspace
- Guest invite links land on `/guest/:token`, continue through `/guest/:token/preflight`, and then enter `/guest/:token/greenroom`
- Studio members can run `/app/studios/:studioId/preflight` before publishing camera, microphone, or screen share into the LiveKit room

## Rollback

- SQL rollback file: `apps/api/prisma/migrations/20260326233000_init/down.sql`
- SQL rollback file: `apps/api/prisma/migrations/20260327175000_studios_slice/down.sql`
- SQL rollback file: `apps/api/prisma/migrations/20260327213000_events_slice/down.sql`
- PowerShell helper: `apps/api/scripts/rollback-last-migration.ps1`
- The rollback helper expects `psql` and `DATABASE_URL`

## Production notes

- Replace all secrets in `.env`
- Replace the development LiveKit key/secret pair and point `LIVEKIT_WS_URL` at a TLS-protected hostname
- Run behind TLS
- Set secure SMTP credentials
- Move data services to dedicated hosts as scale increases
