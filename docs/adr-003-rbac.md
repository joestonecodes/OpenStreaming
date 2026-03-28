# ADR 003: RBAC

## Status

Accepted

## Decision

Represent authorization as server-side permission bundles attached to default or custom workspace roles. Evaluate access with a policy engine that receives workspace membership, role grants, and object ownership context.

## Rationale

- Workspace roles must be customizable
- Entitlements and object ownership checks need to compose cleanly
- Audit logs should record permission-relevant mutations centrally
