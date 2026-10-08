# Web Push Subscriptions And Dashboard UX

Open this reference when changing subscription RPCs, settings state, provider ownership, fallback
notifications, or logout cleanup.

## Subscription boundary

- Authenticate register and unregister RPCs.
- Upsert by endpoint while refreshing authenticated ownership, keys, and expiry.
- Keep browser expiration as epoch milliseconds over RPC and convert at persistence.
- Return minimal status objects, never subscription rows, endpoints, keys, or raw database errors.
- Scope unregister to the authenticated user's matching endpoint and keep it idempotent.
- Disable by unregistering the backend endpoint before browser unsubscribe; treat a false browser
  unsubscribe result as failure.
- Reconcile with the existing service-worker registration. Do not await a readiness promise that
  can leave settings pending indefinitely.
- Subscribe requires an active worker. Request permission first, while the user gesture is still
  fresh, then wait a bounded time for an installing or waiting worker to activate and fail with the
  not-ready error on timeout. Fail immediately when no registration exists.
- Bound register/unregister operations so UI state reaches an actionable error or retry result.

## Provider ownership

- Mount one `PushNotificationsProvider` at the established authenticated layout boundary.
- Create exactly one store in that provider. `usePushNotifications()` reads context and never
  constructs a singleton or fallback.
- Let the store acquire its established auth and query contexts.
- Use private rune-backed state with getters when public class values must be reactive.
- Let TanStack own request data, pending, error, retry, and cancellation state. Do not add manual
  queues, operation IDs, stale tokens, or mirrored mutable state.
- Cache only serializable subscription snapshots, never a live `PushSubscription`.
- Scope query keys to the user and reconcile freshly after mount or identity changes.

## Display ownership

- Keep one foreground toast path.
- A synchronized Push client lets the service worker own system display and ignores duplicate
  notification-stream display events.
- The established fallback stream owns behavior for clients without synchronized Push and for
  desktop-specific fallback behavior.
- Reconcile displayed service-worker notifications on mount and focus, closing durable IDs no
  longer active. Ephemeral alerts have no durable row and reconcile accordingly.
- Keep permission discovery and settings states explicit: checking, unsupported, denied, disabled,
  subscribed, error, and retry.

## Logout

Use the established logout mutation and shared push store when available. Unregister the backend
endpoint and browser subscription before sign-out while the session is still authenticated, but
keep Zero and its local databases intact until sign-out succeeds. A failed sign-out resets the
auth-backed query state and stops without destructive cleanup or navigation. After sign-out, close
Zero, drop its databases, reset query state and the desktop badge, then navigate. Capture ancillary
cleanup failures without preventing the remaining logout steps. Do not build a second push store
solely for routes outside the provider.
