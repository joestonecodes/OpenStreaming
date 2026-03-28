# OpenStream Webhooks

Initial webhook events:

- `workspace.invited`
- `member.role_changed`
- `destination.created`
- `destination.deleted`
- `api_key.created`
- `api_key.revoked`
- `event.created`
- `event.updated`
- `event.deleted`
- `event.status_changed`
- `studio.updated`
- `guest.joined`
- `guest.left`

Webhook deliveries are signed, queued, retried, and audited.

## Delivery headers

- `x-openstream-event`
- `x-openstream-signature`
- `content-type: application/json`

## Signature format

- HMAC-SHA256 of the raw JSON body using the webhook secret revealed at creation time

## Payload envelope

```json
{
  "event": "destination.created",
  "payload": {
    "destinationId": "clx...",
    "workspaceId": "clx...",
    "name": "Sample RTMPS"
  }
}
```

## Initial events

- `workspace.invited`
- `member.role_changed`
- `destination.created`
- `destination.deleted`
- `api_key.created`
- `api_key.revoked`
- `event.created`
- `event.updated`
- `event.deleted`
- `event.status_changed`
- `studio.updated`
- `guest.joined`
- `guest.left`
