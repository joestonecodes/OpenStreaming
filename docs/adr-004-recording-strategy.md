# ADR 004: Recording Strategy

## Status

Accepted

## Decision

Support two complementary recording paths:

- Server-side program recording via LiveKit Egress plus FFmpeg normalization
- Optional client-side local isolated track recording when browser support allows it

## Rationale

- Mixed program feed recording is table stakes
- Local isolated tracks improve post-production quality
- A server-side fallback is required when browser capture is unavailable
