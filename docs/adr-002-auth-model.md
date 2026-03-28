# ADR 002: Auth Model

## Status

Accepted

## Decision

Use first-party email/password authentication with database-backed sessions, email verification, password reset tokens, and an architecture that can later add magic links, OAuth login, OIDC, and SAML.

## Rationale

- Self-hosting users need a working default without external identity dependencies
- Session revocation and auditability are easier with server-side session records
- Business deployments still need future federation support without a rewrite

## Key rules

- Passwords use Argon2id
- Session tokens are opaque and hashed in PostgreSQL
- Invite and reset flows use short-lived server-stored tokens
- Workspace membership decisions never rely on client claims
