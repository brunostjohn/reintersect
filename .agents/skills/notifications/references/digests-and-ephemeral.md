# Digests And Ephemeral Alerts

Open this reference when events must be batched or intentionally omitted from the durable inbox.

## Digested notifications

Use `createNotificationEpisode` when several related activities should produce an immediate durable
notification followed by updates to that same unread row.

- `digest.initial` sets the quiet period and maximum duration before the first summary update.
- `digest.subsequent` sets the window for later updates while the notification remains unread.
- `extractGroupId` identifies the domain group whose activities join one episode.
- `extractActivity` provides the stable activity ID and occurrence time used by the window. The
  occurrence time must never be earlier than when the worker sees the activity: a definition whose
  event IDs carry the time a message was written (chat filing, backfills) clamps it up to `Clock`,
  or a late activity schedules past-due digests that race each other (`postActivity.ts`).
- `membersToCreate` decides which recipients may open an episode for the activity.
- `membersToCreateAtInsert` optionally revalidates episode creation inside the insert transaction
  when the decision must serialize with another write.
- `createFirst` produces the initial durable notification.
- `createDigested` reloads current activity through the requested boundary and may return
  `undefined` when nothing renderable remains.

The durable notification row owns the first and last successfully rendered activity IDs. Redis
owns the episode receipt state and pending timing window. Read or archive actions close the durable episode by clearing
its active group ID; a delayed digest for a closed episode becomes a no-op.

Group IDs and activity IDs must be stable domain IDs. Do not group by display text or
retry-dependent values. Use the shared episode receipt, window, scheduling, and reconciliation
paths rather than adding definition-specific coordination.

Test at least:

- first activity versus joined activity;
- independent recipients and groups;
- activity that was read before episode creation;
- an episode closed before digest execution;
- activity removed before digest execution;
- retry behavior around receipt and window state.

## Ephemeral notifications

Set `ephemeral: true` only when the product explicitly wants realtime and Web Push delivery without
a durable inbox row.

- Ephemeral definitions cannot be digested.
- Return a stable `ephemeralId`; a missing ID is a configuration defect.
- Resolve authorization in `membersToNotify` before the last-moment filter.
- An ephemeral alert has no inbox row, unread count, archive state, or durable mark-read action.
- Keep the shared schema, queue, delivery envelope, and Push pipeline.

Do not choose ephemeral delivery merely to avoid persistence work. The absence of a durable row is
a product semantic and must be reflected in UI, badge, click, and testing behavior. Load `web-push`
whenever changing that behavior.

## Alert recipient filtering

Use `filterAlertRecipients` only for last-moment delivery facts such as live presence or a current
notification mute. It filters realtime publication and Web Push after `membersToNotify` resolves
authorization and durable notification ownership.

- For an ephemeral definition, a filtered recipient receives nothing because no inbox row exists.
- For a durable definition, every member from `membersToNotify` retains the inbox row while the
  filtered alert set controls only realtime publication and Web Push.
- Do not use the alert filter for authorization or relevance rules that should prevent durable
  persistence; those belong in `membersToNotify`.
