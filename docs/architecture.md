# OpenStream Architecture

## Goals

OpenStream is a self-hostable live streaming studio and multistream platform for creators, production teams, agencies, and self-hosting operators. The product target is feature parity with the current creator-facing feature surfaces published by Restream and StreamYard, while improving on captions, transcripts, and open deployment.

This repository is being delivered in fully functional vertical slices. Slice 1 establishes the foundation required for a safe, self-hostable product:

- Identity, sessions, email verification, password reset
- Organizations, workspaces, membership invites, RBAC, custom roles
- Audit logging, API keys, webhooks, entitlement policies
- Asset storage primitives on MinIO/S3
- Custom RTMP destination management with encrypted secrets
- Operator admin console and infrastructure health checks

Streaming studio, guest workflow, media routing, and multistream orchestration are designed here and will land in subsequent slices against the same contracts.

## Competitive Grounding

The product scope is grounded in the current documentation published by Restream and StreamYard. The design specifically accounts for:

- Restream Studio guest flows, virtual backgrounds, screen sharing, presentations, and audio-only participation
- Restream RTMP Source support for bringing OBS, Zoom, or external encoders into a browser studio
- Restream vertical layouts and layout customization
- Restream Chat aggregation across multiple live destinations
- StreamYard guest destinations and guest comment behavior
- StreamYard webinar moderation flows and role-limited chat pinning
- StreamYard branding workflows and background media features

Reference URLs used while shaping the design:

- https://support.restream.io/en/articles/8544194-add-your-encoder-s-feed-to-your-stream-in-studio
- https://support.restream.io/en/articles/9184240-what-you-can-do-as-a-guest-in-restream-studio
- https://support.restream.io/en/articles/9167012-vertical-layouts-in-studio-2-0
- https://support.restream.io/es/articles/2388185-leer-mensajes-de-chat-entrantes
- https://support.streamyard.com/hc/en-us/articles/16889386679572-Can-Guests-Post-Comments-in-the-Chat
- https://support.streamyard.com/hc/en-us/articles/23914479534996-Pin-On-Air-Webinar-Chat-messages
- https://support.streamyard.com/hc/en-us/articles/19298453737492-Video-Backgrounds
- https://support.streamyard.com/hc/en-us/articles/360051856052-Can-I-Join-With-Just-Audio

## Runtime Topology

- `apps/web`: Next.js App Router frontend
- `apps/api`: Fastify API, queue workers, and websocket hub
- PostgreSQL: system of record
- Redis: queues, rate limits, and live state fanout
- MinIO: S3-compatible object storage
- Mailpit: local SMTP sink for bootstrap and testing

Planned media services:

- LiveKit server and egress for browser sessions and recording
- FFmpeg workers for playout, compositing, and export
- Optional coturn for NAT traversal

## Domain Modules

1. Identity and auth
2. Organizations, workspaces, and teams
3. RBAC and permission bundles
4. Studio orchestration
5. Guest access and invite flows
6. WebRTC media routing
7. Scene graph and control surface
8. Asset library and storage pipeline
9. Destination connectors
10. Multistream orchestration
11. Recording service
12. Comments and moderation
13. Analytics and telemetry
14. Scheduling and pre-recorded events
15. Entitlements and quotas
16. Instance admin
17. Public API and webhooks
18. Notifications and audit logs

The first implementation slice covers modules 1, 2, 3, 8, 9, 15, 16, 17, and 18.

## Principles

- Self-hostable first
- No client trust
- Secure defaults
- Explicit module boundaries
- Operable on day one with Docker Compose
- Community-readable code and docs

## Data Model Overview

Initial slice entities:

- `User`
- `Session`
- `EmailVerificationToken`
- `PasswordResetToken`
- `Workspace`
- `Membership`
- `Role`
- `Invitation`
- `AuditLog`
- `ApiCredential`
- `WebhookEndpoint`
- `Asset`
- `Destination`
- `EntitlementGrant`

Planned media entities:

- `Studio`
- `StudioParticipant`
- `StudioInvite`
- `Scene`
- `SceneItem`
- `Event`
- `BroadcastRun`
- `Recording`
- `Comment`
- `Transcript`

## Auth Model

- Passwords hashed with Argon2id
- Database-backed sessions with opaque hashed tokens
- `HttpOnly` cookies with secure production defaults
- Email verification and password reset via short-lived tokens
- Session revocation and immutable audit logs

## Workspace and RBAC Model

OpenStream supports personal ownership and shared workspaces. Each workspace has:

- A default entitlement tier
- Seeded default roles
- Optional custom roles with permission bundles
- Separate destinations, assets, audit history, and webhook endpoints

Authorization is enforced by a shared server-side policy engine. Frontend checks are advisory only.

## Storage Model

MinIO/S3 is the default storage backend. Slice 1 includes:

- Bucket bootstrap and health checks
- Object metadata in PostgreSQL
- Signed upload and download URL support
- Workspace ownership checks
- Audit logging on destructive actions

## Destination Model

Destination connectors use a provider interface.

- `custom-rtmp` ships first
- OAuth-native connectors are added later
- Secrets are encrypted at rest
- Connection tests validate URLs, block private targets by default, and attempt bounded socket connectivity

## Events and Webhooks

Every important mutation emits a domain event used for:

- Audit logs
- Webhook delivery
- Email notification jobs

Initial events:

- `workspace.invited`
- `member.role_changed`
- `destination.created`
- `destination.deleted`
- `api_key.created`
- `api_key.revoked`

## UI Shape

The web app is split into:

- Public marketing and auth routes
- Authenticated workspace management routes
- Operator admin routes

Authenticated management surfaces use client-side data fetching so browser cookies work cleanly with the API across local ports and Docker Compose.

## Live Media Roadmap

The future media stack is anchored on LiveKit plus FFmpeg.

- LiveKit handles browser WebRTC rooms and participant state
- LiveKit Ingress supports RTMP input and external source bridging
- LiveKit Egress records room composites and pushes RTMP outputs
- FFmpeg handles branded playout, pre-recorded streams, normalization, and export packaging

## Delivery Plan

### Slice 1

- Monorepo, Docker Compose, docs
- Auth, sessions, workspaces, RBAC, audit, API keys, webhooks
- MinIO-backed assets and custom RTMP destinations
- Admin health checks and first-run onboarding

### Slice 2

- Self-hosted LiveKit integration
- Studio creation, guest links, greenroom, backstage, device preflight

### Slice 3

- Mixed program output, multistream orchestration, RTMP/RTMPS egress
- Scheduling and pre-recorded playout

### Slice 4

- Branding, overlays, comments, cloud recordings

### Slice 5

- Analytics, public API expansion, advanced webhooks, agency workflows

### Slice 6

- Local isolated tracks, webinar mode, captions, transcripts, polish
