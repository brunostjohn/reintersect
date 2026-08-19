# Zero Wake-Up And Lifecycle

Open this reference when a hidden page, service worker, notification, logout flow, or provider
lifecycle must wake or close Zero.

## Wake-up contract

`z.wakeUp(options?)` forwards to the repository's pinned visibility-watcher integration.
`z.connection.connect()` is not equivalent because a hidden connection loop can remain gated on
document visibility.

- `z.wakeUp()` temporarily treats a runnable hidden page as active and restarts the normal hidden
  disconnect timer.
- Repeated calls reset that timer.
- `z.wakeUp({ keepAlive: true })` keeps the current hidden period active until a real visibility
  cycle.
- A later visible-to-hidden transition restores ordinary sleeping.
- Stale timers must not hide a genuinely visible page.
- Closed clients and runtimes without `document` must remain safe.

The exact interval and patched behavior are implementation details of the pinned Zero version.
Inspect installed source and focused watcher tests on every Zero upgrade.

## Service-worker bridge

A worker cannot execute page Zero. It posts the established wake-up message to runnable window
clients; a listener below `ZeroProvider` calls the contextual `z.wakeUp()`. Messaging is best
effort: it cannot force frozen/discarded JavaScript to run or make a hidden page visible.

Load `web-push` before changing the worker message, notification delivery, or click flow.

## Provider and cleanup

- `ZeroProvider` owns the contextual client. Utilities inside it acquire `useZero()` rather than
  receiving a client dependency bag.
- A utility that intentionally runs outside the provider may check the established context key and
  skip Zero-only cleanup. It must not construct a fallback Zero client.
- Close Zero and remove local databases through established logout/cleanup ownership.
- Do not let optional cleanup failure strand sign-out or create a second client solely for cleanup.

## Tests

Retain coverage for hidden wake-up, repeated calls, `keepAlive`, real visibility reset, stale-timer
protection, closed clients, service-worker messages, and runtimes without `document`.
