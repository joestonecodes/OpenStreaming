# Progress

## Current slice

Slice 5 reshapes the studio UI around a dedicated stage editor while keeping the earlier media foundation:

- Dedicated `/app/studios/:studioId/stage` route with a stage-first layout
- Real scene-layout persistence endpoint for slot assignment, layout changes, background changes, and frame-shape updates
- Shared stage-layout normalization helpers used by both the API and the Next.js app
- Drag-and-drop stage slot assignment for on-stage and backstage sources
- Compact media dock variant so device and transport controls can live beside the stage without overwhelming the page
- Studio list and preflight flow updated to favor the new stage route
- Stage shell refined toward current Restream/StreamYard patterns with scenes on the left, preview-centered stage, a cleaner right rail, and a darker dock surface
- Screenshot-driven parity pass moved live controls under the preview and shifted guest/source operations into the side rail so the studio reads more like a broadcast console than a dashboard
- Shared UI primitives and global surfaces now use a flatter, lower-radius visual system for a cleaner, less bubbly management experience

## Completed so far

- Architecture document
- ADRs for media stack, auth, RBAC, recording, and deployment
- AGPL licensing decision
- Compose topology and root task runner contracts
- Fastify API with auth, workspace, resource, studio, event, guest, admin, and LiveKit media-session routes
- Next.js management UI for landing, pricing, auth, dashboard, studios, control room, studio preflight, guest join, guest preflight, greenroom, event scheduler, event detail, workspaces, team, destinations, assets, audit, API keys, webhooks, entitlements, settings, security, and admin
- Prisma schema, three migration sets, rollback SQL, and expanded demo seed script
- API unit tests for crypto, slug, destination URL validation, studio rules, stage layout helpers, studio media helpers, and event scheduling rules

## Migrations

- `apps/api/prisma/migrations/20260326233000_init/migration.sql`
- `apps/api/prisma/migrations/20260326233000_init/down.sql`
- `apps/api/prisma/migrations/20260327175000_studios_slice/migration.sql`
- `apps/api/prisma/migrations/20260327175000_studios_slice/down.sql`
- `apps/api/prisma/migrations/20260327213000_events_slice/migration.sql`
- `apps/api/prisma/migrations/20260327213000_events_slice/down.sql`
- Rollback helper: `apps/api/scripts/rollback-last-migration.ps1`

## Environment variables

Current required runtime values are defined in `.env.example`:

- `DATABASE_URL`
- `REDIS_URL`
- `SESSION_SECRET`
- `TOKEN_ENCRYPTION_KEY`
- `SMTP_*`
- `S3_*`
- `LIVEKIT_API_URL`
- `LIVEKIT_WS_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`
- `LIVEKIT_NODE_IP`
- `ALLOW_PRIVATE_RTMP_DESTINATIONS`
- `QUEUE_DRIVER`

## Verification completed

- `apps/api` TypeScript compile passed
- `apps/api` production build passed
- `apps/web` TypeScript compile passed
- `apps/web` production `next build` passed
- Prisma client generation passed
- API unit tests passed: 7 files, 28 tests
- Docker Compose rebuild passed with the LiveKit service included
- `GET /health/live` returned `200`
- `GET /health/ready` returned `200` with `livekit: true`
- `GET http://localhost:7880` returned `OK`
- Host media-session issuance succeeded for the seeded demo workspace and studio
- Guest invite join and guest media-session issuance succeeded end-to-end against the running stack

## Remaining gaps after this slice

- Browser control-room orchestration, guest links, greenroom state, stage editing, studio live sync, event scheduling, and browser RTC media transport are implemented, but compositor output, external ingest, recording, comments aggregation, analytics, captions, and multistream egress are still outstanding
- Playwright E2E coverage and API integration coverage still need to be added in later slices
