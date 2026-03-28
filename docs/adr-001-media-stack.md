# ADR 001: Media Stack

## Status

Accepted

## Decision

Use a self-hosted LiveKit-based media stack for browser sessions, combined with FFmpeg workers for composition, playout, and export workflows.

## Context

OpenStream needs:

- Browser guest participation
- Backstage and on-stage controls
- Room recording and RTMP egress
- Scalable media routing
- A credible path to RTMP source ingestion

Building directly on mediasoup would maximize control but slow the first path to a usable end-to-end product.

## Why LiveKit

- Mature self-hosted SFU
- Rooms, participants, ingress, and egress primitives already exist
- Faster path to real browser studio sessions and server-side recording
- Cleaner path to RTMP source ingestion in early releases

## Consequences

- OpenStream still owns scene logic and production controls
- Advanced branded output relies on FFmpeg workers
