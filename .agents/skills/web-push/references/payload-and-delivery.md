# Web Push Payload And Delivery

Open this reference when changing serialization, size projection, worker delivery, presence gating,
or endpoint failure handling.

## Payload

- SuperJSON-serialize the complete visible-notification envelope exactly once.
- Validate the parsed envelope with the current Effect Schema.
- Require `organizationId` on delivery decode. Writers keep notification fields flat and add the
  routing field without duplicating it on the persisted notification row.
- Keep notification fields in the shared delivery shape; do not nest a second serialized `data`
  string.
- Use the shared browser-notification argument constructor for page and service-worker display.
- Preserve title, body, icon, tag, organization routing, redirect target, and the explicit ephemeral
  marker required by current source.
- Keep the Web Push plaintext within the current tested byte limit. Shorten only the Push projection
  at Unicode code-point boundaries; do not truncate the durable or realtime notification.
- `serializeWebPushPayload` drops `richSubject` and `richBody` from the delivery before it measures
  or shortens anything, so Push always carries the plain `subject` and `body`. Never size-fit or
  truncate the rich TipTap copies; the realtime stream and the durable row keep them.
- Compatibility decoding requires evidence of an older deployed writer or persistent worker, an
  owner, a removal condition, and tests for both paths.

## Delivery

- Attempt every applicable subscription with the current bounded concurrency.
- Catch failure per endpoint so one endpoint does not stop later endpoints.
- Prune only endpoint-expired/not-found statuses established by current code and tests.
- Log safe subscription IDs and counts, never endpoint URLs or key material.
- Keep Push preparation and delivery best effort relative to durable notification creation.
- Do not send cleanup-only Push messages: every accepted user-visible Push must display a visible
  notification.

## Presence gating

- Read and prune the member-scoped focused-dashboard presence record before Push preparation.
- A live focused connection for that member suppresses Web Push while realtime publication remains.
- Focus in another membership must not suppress delivery for this member.
- Presence read failure fails open to Push.
- Determine focus from actual visibility, window focus, recent activity, and notification-stream
  readiness according to current implementation.

## Evidence

Once the worker receives a Push event, transport succeeded. Continue diagnosis at parsing,
validation, display, permission, secure context, browser policy, or OS presentation rather than
repeating endpoint-delivery explanations.
