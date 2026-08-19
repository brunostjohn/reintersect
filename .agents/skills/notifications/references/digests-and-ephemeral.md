# Digests And Ephemeral Alerts

Open this reference when events must be batched or intentionally omitted from the durable inbox.

## Digested notifications

Use a digest when several related events should produce an immediate first notification followed
by a grouped summary.

- `digest` sets the bounded collection window.
- `extractGroupId` identifies the domain group whose events combine.
- `extractId` identifies one event within that group.
- `createFirst` produces the initial durable notification.
- `createDigested` reloads the surviving event IDs and may return `undefined` when nothing valid
  remains.
- `filterDigestedEvents` is optional and removes events no longer authorized or relevant for one
  recipient before summary creation.

Group IDs and event IDs must be stable domain IDs. Do not group by display text or retry-dependent
values. Preserve the shared coordinator, claim, cleanup, and retry behavior; do not add a second
timer or Redis protocol inside a definition.

Test at least:

- first event versus joined event;
- independent recipients and groups;
- events removed before digest execution;
- empty filtered digest cleanup;
- retry behavior around stored digest state.

## Ephemeral notifications

Set `ephemeral: true` only when the product explicitly wants realtime and Web Push delivery without
a durable inbox row.

- Ephemeral definitions cannot be digested.
- Return a stable `ephemeralId`; a missing ID is a configuration defect.
- Use `filterEphemeralRecipients` only for last-moment delivery facts such as live presence.
- Resolve authorization in `membersToNotify` before the last-moment filter.
- An ephemeral alert has no inbox row, unread count, archive state, or durable mark-read action.
- Keep the shared schema, queue, delivery envelope, and Push pipeline.

Do not choose ephemeral delivery merely to avoid persistence work. The absence of a durable row is
a product semantic and must be reflected in UI, badge, click, and testing behavior. Load `web-push`
whenever changing that behavior.
