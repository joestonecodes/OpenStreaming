# ADR 005: Deployment

## Status

Accepted

## Decision

Ship Docker Compose as the default deployment target and keep services split so operators can later scale PostgreSQL, Redis, MinIO, RTC, and workers independently.

## Rationale

- Compose is the fastest path to real self-hosting
- Single-node deployment should work for creators and small teams
- Clear service boundaries make later Helm or Terraform support viable
