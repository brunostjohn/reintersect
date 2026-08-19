# Service Worker And Zero

Open this reference for Push event handling, notification clicks, authenticated mark-read,
reconciliation, or hidden-client wake-up.

## Push event

- Keep the complete asynchronous flow inside `event.waitUntil`.
- Parse and validate the current payload before use.
- Close visible notifications matching exact piggybacked dismissal IDs before showing the incoming
  notification.
- Every valid user-visible Push calls `showNotification`; do not silently consume it.
- Do not update the badge for an ephemeral alert because no unread row exists.
- Post the established Zero wake-up message to runnable same-origin window clients, including
  uncontrolled clients. Client lookup failure must not block visible display.
- Use `globalThis.location` in code shared by pages and workers.

## Click behavior

- Close the clicked notification immediately.
- Mark read only for a string durable notification ID; ephemeral alerts have no row.
- Start navigation/focus and mark-read concurrently within the same `event.waitUntil`.
- Route through the notification's authorized organization before navigating to its target.
- Focus and message an existing client when available; otherwise open the authenticated resolver.
- Catch mark-read failure without blocking navigation.

## RPC ownership

- Use the authenticated one-shot Push RPC client and established transport/serialization.
- Do not construct raw Zero or import the dashboard's long-lived runtime in the worker.
- Mark-read is user-owned across workspaces and idempotently hides missing, foreign, already-read,
  and ephemeral cases.
- Reconciliation returns only candidate IDs still owned, unread, unarchived, and unsnoozed.
- Use `Clock` for timestamps, sanitize database failures, and queue dismissal only after an actual
  durable update.

## Zero wake-up

`connection.connect()` does not replace the pinned `wakeUp` visibility behavior. The worker sends
a message; a listener beneath `ZeroProvider` calls contextual `z.wakeUp()`. Read the
`zero-frontend` wake-up reference before modifying this bridge, and inspect the pinned Zero source
on upgrades.
