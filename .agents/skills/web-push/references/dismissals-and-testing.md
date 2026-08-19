# Push Dismissals And Testing

Open this reference when changing read/archive/delete dismissal propagation or validating the full
Push path.

## Dismissal contract

- Store exact pending notification IDs in the established user-scoped Redis structure with its
  bounded retention.
- Queue dismissals only after the durable transaction commits.
- Queue when marking read, archiving, applying an affected read key, or deleting rows through a
  delete key. Do not queue when marking unread or unarchiving.
- Capture exact affected IDs before deletion, then queue them for each owning user after commit.
- The dismissal job accumulates IDs; it does not send a standalone Push.
- Piggyback a bounded batch only on a real new-notification Push and send the same batch to each
  subscription in that delivery attempt.
- Do not pop pending dismissals when no subscription will be attempted or focused presence suppresses
  Push.
- Treat browser reconciliation as the authoritative repair because Push acceptance is not display
  acknowledgement.

At a Zero server mutation, use the established deferred post-commit scheduling pattern. Catch and
log only a deliberately best-effort scheduling failure; never catch the durable mutation around it.

## Required coverage

- SuperJSON round-trip, schema validation, size projection, and exact-ID piggyback behavior.
- Subscription ownership transfer, expiry conversion, idempotent unregister, and sanitized errors.
- Every endpoint attempted, current prune statuses, bounded concurrency, and durable-job isolation.
- Redis retention, bounded atomic pop, same-payload fanout, and every scheduling condition.
- Mark-read and reconciliation ownership across workspaces, no-op cases, timestamps, and deferred
  failure behavior.
- One provider/store, identity changes, permission states, register/unregister ordering, fallback
  display ownership, and focus reconciliation.
- Worker visible display, invalid payloads, client lookup failure, click navigation, ephemeral
  behavior, and Zero wake-up.

Trace failures in order: browser subscription, backend attempt, worker receipt, parse/validation,
`showNotification`, then browser/OS display and click. Use `dev-stacks` for every service-backed or
browser validation and preserve the established PWA registration.
