# OpenStream API

The API is REST-first and workspace-scoped. The initial slice exposes endpoints for:

- `GET /public/bootstrap-status`
- `GET /public/pricing`
- `GET /health/live`
- `GET /health/ready`
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/logout`
- `GET /auth/me`
- `POST /auth/verify-email/resend`
- `POST /auth/verify-email/consume`
- `POST /auth/password/forgot`
- `POST /auth/password/reset`
- `GET /auth/sessions`
- `DELETE /auth/sessions/:sessionId`
- `PATCH /auth/profile`
- `GET /workspaces`
- `POST /workspaces`
- `GET /workspaces/:workspaceId`
- `PATCH /workspaces/:workspaceId`
- `GET /workspaces/:workspaceId/members`
- `GET /workspaces/:workspaceId/roles`
- `POST /workspaces/:workspaceId/roles`
- `GET /workspaces/:workspaceId/invitations`
- `POST /workspaces/:workspaceId/invitations`
- `POST /workspaces/:workspaceId/members/:membershipId/role`
- `POST /invitations/accept`
- `GET /workspaces/:workspaceId/audit`
- `GET /workspaces/:workspaceId/entitlements`
- `PATCH /workspaces/:workspaceId/entitlements`
- `GET /me/api-tokens`
- `POST /me/api-tokens`
- `DELETE /me/api-tokens/:credentialId`
- `GET /workspaces/:workspaceId/api-keys`
- `POST /workspaces/:workspaceId/api-keys`
- `DELETE /workspaces/:workspaceId/api-keys/:credentialId`
- `GET /workspaces/:workspaceId/webhooks`
- `POST /workspaces/:workspaceId/webhooks`
- `DELETE /workspaces/:workspaceId/webhooks/:endpointId`
- `GET /workspaces/:workspaceId/assets`
- `POST /workspaces/:workspaceId/assets/request-upload`
- `POST /workspaces/:workspaceId/assets/:assetId/complete`
- `GET /workspaces/:workspaceId/assets/:assetId/download`
- `DELETE /workspaces/:workspaceId/assets/:assetId`
- `GET /workspaces/:workspaceId/destinations`
- `POST /workspaces/:workspaceId/destinations/test`
- `POST /workspaces/:workspaceId/destinations`
- `PATCH /workspaces/:workspaceId/destinations/:destinationId`
- `DELETE /workspaces/:workspaceId/destinations/:destinationId`
- `GET /workspaces/:workspaceId/studios`
- `POST /workspaces/:workspaceId/studios`
- `GET /workspaces/:workspaceId/studios/:studioId`
- `POST /workspaces/:workspaceId/studios/:studioId/media-session`
- `POST /workspaces/:workspaceId/studios/:studioId/status`
- `POST /workspaces/:workspaceId/studios/:studioId/scenes`
- `POST /workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/activate`
- `POST /workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/duplicate`
- `POST /workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/config`
- `POST /workspaces/:workspaceId/studios/:studioId/invites`
- `POST /workspaces/:workspaceId/studios/:studioId/participants/:participantId/state`
- `GET /guest-invites/:token`
- `POST /guest-invites/:token/join`
- `GET /guest-participants/:participantId`
- `GET /guest-participants/:participantId/media-session`
- `POST /guest-participants/:participantId/ready`
- `POST /guest-participants/:participantId/leave`
- `GET /workspaces/:workspaceId/events`
- `POST /workspaces/:workspaceId/events`
- `GET /workspaces/:workspaceId/events/:eventId`
- `PATCH /workspaces/:workspaceId/events/:eventId`
- `POST /workspaces/:workspaceId/events/:eventId/status`
- `POST /workspaces/:workspaceId/events/:eventId/duplicate`
- `DELETE /workspaces/:workspaceId/events/:eventId`
- `GET /admin/overview`
- `GET /admin/users`
- `GET /admin/workspaces`

Cookie-authenticated mutation routes require the `x-csrf-token` header from `GET /auth/me`.

## Realtime

- `GET /ws/studios/:studioId`
  Member clients authenticate through the session cookie.
  Guest clients authenticate with `participantId` and `guestToken` query parameters.
  The server pushes `studio.snapshot` payloads whenever scenes, participants, or studio status change.

## Browser media notes

- `POST /workspaces/:workspaceId/studios/:studioId/media-session`
  Returns a LiveKit room name, participant identity, JWT access token, and fresh studio snapshot for an authenticated workspace member.
- `GET /guest-participants/:participantId/media-session`
  Returns the same LiveKit session contract for an authenticated guest participant when `x-guest-token` is present.
- Both endpoints are authorization-gated and backed by persisted `studioParticipant` records rather than anonymous client-side room joins.

## Stage editor notes

- `POST /workspaces/:workspaceId/studios/:studioId/scenes/:sceneId/config`
  Persists the normalized stage-scene config for a scene, including layout preset, stage slots, background theme, label visibility, and slot frame shapes.
- The stage editor route uses the same persisted scene config that is broadcast over studio realtime snapshots, so refreshes and collaborator updates stay in sync.

## Event scheduling notes

- Broadcast events are workspace-scoped and can be `LIVE_STUDIO` or `PRE_RECORDED`
- Create and update payloads support title, description, privacy, tags, studio linkage, asset linkage, destination mapping, countdown metadata, trim metadata, and scheduled time
- Recurring create requests support `NONE`, `DAILY`, `WEEKLY`, and `MONTHLY` frequencies with up to `24` generated occurrences
- Event state transitions are server-validated: `DRAFT`, `SCHEDULED`, `LIVE`, `COMPLETED`, and `CANCELLED`
