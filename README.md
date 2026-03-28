# OpenStream

OpenStream is a self-hostable live streaming studio and multistream platform for creators, podcast hosts, production teams, agencies, and self-hosting operators.

This repository currently ships a production-oriented foundation with real management, studio, and scheduling surfaces on a Compose-ready backend:

- First-party auth with email verification, password reset, and revocable sessions
- Workspaces, teams, RBAC, invites, audit logs, API keys, and webhooks
- Entitlement policy engine for pricing and feature enforcement
- MinIO-backed asset storage primitives
- Custom RTMP destination management with encrypted secrets and validation
- Reusable studios with guest invites, greenroom controls, scenes, live state sync, and LiveKit-backed browser media transport
- Event scheduler and event detail pages with recurring series, destination mapping, and state controls
- Docker Compose for single-node self-hosting
- PostgreSQL migrations and a demo seed script

Architecture and delivery notes live in [docs/architecture.md](docs/architecture.md) and [docs/progress.md](docs/progress.md).

## Quickstart

1. Copy `.env.example` to `.env`
2. Install dependencies with `node_modules\.bin\pnpm install` or `pnpm install`
3. Generate Prisma client with `node_modules\.bin\pnpm --filter @openstream/api prisma generate`
4. Start the stack with `docker compose up --build`
5. Seed demo data with `docker compose exec api pnpm --filter @openstream/api seed`
6. Open `http://localhost:3000`

Supporting service UIs:

- Mailpit: `http://localhost:18025`
- MinIO console: `http://localhost:19001`
- LiveKit signaling: `ws://192.168.1.5:7880`
- LiveKit ICE fallback: `localhost:7881/tcp` and `localhost:7882/udp`

Local media note:

- On Docker Desktop for Windows and macOS, set `LIVEKIT_NODE_IP` and `LIVEKIT_WS_URL` to your host LAN IP instead of `127.0.0.1` or media transport may fail even when the signaling socket connects.

After seeding, the demo account includes:

- A workspace named `Demo Studio`
- A reusable browser studio named `Weekly Control Room`
- Default scenes and a sample greenroom guest for control-room testing
- A scheduled event named `Friday Creator Q&A`
- A draft event named `Podcast Roundtable Draft`

Demo seed credentials:

- Email: `demo@openstream.local`
- Password: `openstream123!`

## License

OpenStream is licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).
