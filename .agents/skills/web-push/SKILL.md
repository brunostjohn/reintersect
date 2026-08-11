---
name: web-push
description: Reintersect standards-based Web Push conventions for VAPID, subscriptions, browser notification UX, service-worker delivery and clicks, dismissal, logout cleanup, and Zero wake-up. Use for any change involving Web Push, PushManager, browser notifications, push RPCs, VAPID, notification dismissal, push settings, or service-worker notification events.
---

# Web Push at Reintersect

This skill owns browser transport and UX for durable Reintersect notifications. Load only the
additional skill for the subsystem being changed: `notifications` for creation and digests,
`background-jobs` for workers and scheduling, `effect-best-practices` for RPC and service code,
`svelte5-best-practices` for dashboard state, `zero-frontend` for page Zero behavior, or
`better-auth-best-practices` for logout.

Inspect the current implementation before changing the contract. The main ownership points are the
Push RPC in the backend, `UserWebPushSubscription`, notification delivery workers, dashboard push
state, the shared browser-notification constructor, and `service-worker.js`.

For live browser and PWA validation, inspect `pnpm stack status --json`, then use
`pnpm dev:portless` and the exact dashboard origin from `pnpm stack urls --json`. Never use an
unscoped Portless alias or a fixed development port. `pnpm preview:pwa` remains a legacy,
non-worktree-safe workflow; do not run it concurrently from agent worktrees or stop the global
Portless proxy to make it work. Surface that limitation when a production-mode PWA preview is
required.

## Non-negotiable boundaries

- Durable notification creation and Web Push delivery are separate failure boundaries. A push
  failure must not retry or duplicate the parent notification-creation job.
- Undigested definitions may explicitly set `ephemeral: true` for transport-only alerts. They still
  produce a complete notification-shaped Redis/Web Push envelope, but they never insert a
  `Notification` row and must not appear in the home feed.
- SvelteKit registration is disabled with `kit.serviceWorker.register: false`; `UpdatePlease.svelte`
  owns the single manual VitePWA registration and update flow.
- Preserve the current PWA choices unless the user explicitly changes them:
  - `kit.serviceWorker.register: false`;
  - VitePWA `injectRegister: false`;
  - VitePWA `kit.includeVersionFile: false`;
  - VitePWA `kit.spa: true`;
  - the existing navigation fallback, update flow, and manifest behavior.
- VAPID is required. The browser needs the public key as
  `PushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` — Chromium rejects
  subscriptions without `userVisibleOnly` — and delivery needs the matching public/private pair
  and subject server-side.
- Keep the dev, staging, and production public keys in SvelteKit's generated public environment
  bindings. Keep the private key and subject server-side. Never manually declare
  `$env/static/public`, regenerate provisioned keys, remove required env imports, expose the private
  key, or add a duplicate public-key endpoint incidentally.
- `/rpc/push` owns authenticated subscription lifecycle and push-click mark-read. It is not a
  public-key discovery endpoint. `RegisterWebPushSubscription` validates the endpoint in its
  handler body and fails with `PushEndpointUnsupportedError` unless it is a portless HTTPS URL on
  a real browser push-service host (Google FCM/GCM, Microsoft WNS, Apple, Mozilla autopush
  including its staging/dev hosts) — so the delivery worker can never be steered at an arbitrary
  host. The host allowlist lives next to the handler in `apps/backend/src/routes/push.ts`.
- Do not alter deployment configuration, environment topology, Zero publication, VAPID
  provisioning, or PWA registration to resolve an unrelated test or display problem.

## Payload and browser notification contract

SuperJSON-serialize the complete visible-notification envelope exactly once:

```ts
interface WebPushPayload {
  type: "newNotification";
  data: Notification;
  dismissedNotificationIds?: string[];
}
```

Send new notifications with:

```ts
stringify({
  type: "newNotification",
  data: { ...notification, organizationId },
  dismissedNotificationIds,
});
```

During the workspace-routing rollout, `organizationId` is optional on decode so new clients accept
flat deliveries from an older worker. Writers keep notification fields flat and add
`organizationId`; older clients ignore that extra field and continue displaying the notification.
Remove the optional reader only after the updated worker and persistent service workers have aged
out.

Never ordinary-JSON the outer envelope and never convert `data` into a serialized string. Whole
envelope SuperJSON preserves Prisma `Date` values. The service worker reads `event.data.text()`,
SuperJSON-parses the envelope, and validates the decoded payload.

The local notification stream still carries ephemeral deliveries. A focused, active subscribed
dashboard displays them from the stream because its focused-presence lease suppresses Web Push and
there is no durable row for Zero to reveal. An unfocused or idle subscribed dashboard leaves their
display to the service worker so the stream and Web Push do not show duplicates.

Keep the serialized plaintext at or below 3,993 UTF-8 bytes. Preserve the complete durable row and
Redis realtime envelope; only the Web Push projection may be shortened. Measure the actual
SuperJSON envelope, truncate `body` at Unicode code-point boundaries with an ellipsis, then
truncate `subject` only when an empty body still cannot fit. If non-visible metadata alone exceeds
the limit, report the delivery error and skip that Push without failing the parent notification
job.

Apply one-use schema decoding inline:

```ts
Schema.decodeUnknownSync(WebPushPayloadSchema)(parse(event.data.text()))
```

Do not create a curry-only `decodeWebPushPayload` alias.

Use the shared `toBrowserNotificationArgs(delivery)` for both page
`new Notification(title, options)` and worker
`registration.showNotification(title, options)`. It accepts the already-validated delivery
and preserves:

- `subject` as title;
- `body`;
- avatar as `icon`;
- notification ID as `tag`;
- `{ id, organizationId, redirectUrl }` in `options.data`, plus `ephemeral: true` only for
  transport-only alerts.

Before displaying the incoming notification, close a visible notification when its stored
`data.id` or `tag` appears in `dismissedNotificationIds`. Missing or empty matcher arrays close
nothing. Do not send a push containing cleanup alone: Chrome requires every accepted
`userVisibleOnly` push to produce a user-visible result and may synthesize a generic notification
when the application does not.

## Subscription lifecycle

`UserWebPushSubscription` has a unique endpoint, user ownership, nullable `expiresAt`, auth and
p256dh keys, a user index, and cascade deletion.

- Browser `expirationTime` stays as epoch milliseconds over RPC and becomes `Date` only at
  persistence.
- `RegisterWebPushSubscription` is authenticated, upserts by endpoint, refreshes ownership, keys,
  and expiry, and returns only `{ registered: true }`.
- `UnregisterWebPushSubscription` deletes only the authenticated user's matching endpoint, is
  idempotent, and returns only `{ registered: false }`.
- Never return subscription rows, endpoints, keys, or raw database failures.
- Device disable unregisters the backend endpoint first, then calls
  `PushSubscription.unsubscribe()`. Treat a `false` result as failure.
- Browser reconciliation uses `navigator.serviceWorker.getRegistration()`. Do not await
  `navigator.serviceWorker.ready` in this path because it can leave Settings on "Working…"
  indefinitely.
- Bound the push store's registration and unregistration RPCs so TanStack reaches an actionable
  error/retry state. The shared `unregisterWebPushEndpoint` helper carries the 15-second bound for
  both the store and the context-free logout path so cleanup can never hang logout; change the
  bound only with evidence.

## Delivery and dismissal

- Attempt every subscription with bounded concurrency; the current intentional bound is 10.
- Catch delivery failure per endpoint so one failure does not stop later endpoints.
- Prune only 404/410 endpoints. Log other failures with safe subscription IDs, never endpoints or
  keys.
- Keep new-notification push preparation and delivery best effort relative to durable notification
  creation.
- Store pending dismissal IDs in one user-scoped Redis Set with a seven-day TTL. Store exact
  notification IDs only; do not store delete keys or device-specific state.
- Queue IDs after committed `changeReadStatus` only when `isRead` is true, after
  `markReadByReadKey` only when unread rows were affected, and after committed
  `changeArchivedStatus` only when `isArchived` is true. Never queue IDs when marking unread or
  unarchiving.
- Delete-key removal captures the exact affected notification IDs grouped by user before deletion,
  commits the deletion, then queues those IDs for their owners.
- Use the `queue-push-notification-dismissals` job for this post-commit accumulation. It updates
  Redis only; it never sends Web Push.
- At a Zero mutation boundary, use the established post-commit form:

```ts
yield* schedule("queue-push-notification-dismissals", {
  payload: { userId, ids },
}).pipe(
  defer,
  Effect.when(() => shouldSchedule),
);
```

If a post-commit scheduling action is deliberately best effort, log and ignore only that
scheduling failure. Do not catch the durable mutation or entire worker.

When a real new-notification push has subscribers, atomically pop at most 16 pending IDs and attach
that same batch to the payload sent to every subscription for the user. Do not pop cleanup for a
user with no subscriptions or for a member whose focused dashboard causes Push to be skipped.
Push-service acceptance is not browser acknowledgement: a failed or partially delivered piggyback
may lose the popped batch, and the focus reconciliation path is the authoritative repair.

Before popping dismissals or preparing deliveries, clean and read the member-scoped
focused-dashboard ZSET maintained by authenticated realtime activity. If any live connection for
that member is focused, publish only to the existing Redis stream and skip Web Push. Focus in
another membership must not suppress this member's Push because the notification stream is
member-scoped. A presence read failure fails open to Push.

The dashboard reports `focused` only while the tab is visible, the window has focus, the user has
been active within the last 60 seconds, and the notification stream is ready. Going idle, blurring,
or hiding releases member-wide Push hush (including DM-viewing suppression, which is gated on the
same lease), so delivery resumes on every subscribed device while nobody is looking.

## Service worker behavior

- Keep the complete asynchronous push and click flows inside `event.waitUntil`.
- Add JSDoc argument types to JavaScript service-worker helpers and event handlers.
- Inline a one-use decoder. Avoid helpers that merely rename or forward one expression, and never
  use an IIFE inside an event handler.
- Validate the `newNotification` payload and close notifications matching any piggybacked exact
  IDs before displaying the incoming notification.
- Every valid Push that reaches the worker must call `showNotification`. Never finish a
  `userVisibleOnly` Push silently: Chrome may replace it with a generic background-update
  notification. Focus routing belongs in the server-side presence gate, not in the worker.
- Inspect same-origin windows with
  `clients.matchAll({ type: "window", includeUncontrolled: true })` only for Zero wake-up. Start
  visible notification work without waiting for client lookup; lookup failure returns an empty list.
- Do not update the application badge for an ephemeral alert because it has no unread row to justify
  the badge.
- After every valid push, post `{ type: "wakeUpZero" }` to every runnable window client, including
  uncontrolled clients.

On a service-worker notification click:

- close the notification immediately;
- request mark-read only when `notification.data.id` is a string and the notification is not marked
  ephemeral;
- begin focus/open navigation and mark-read concurrently;
- decode the browser-owned notification data, route through the delivery organization, switch the
  active organization in the authenticated app, and only then navigate to the notification target;
- when a window client exists, focus that exact client and send the organization and target to it
  with `postMessage`; when no client exists, open the authenticated notification resolver URL;
- keep both Promises in the same `event.waitUntil`;
- catch and log only mark-read failure so it never blocks navigation.

The worker uses an authenticated one-shot Push RPC client with `RpcClient.make(PushRPC)`, the shared
HTTP protocol, `FetchHttpClient`, NDJSON serialization, `credentials: "include"`, and
`Effect.scoped`. Do not use the dashboard's long-lived runtime or construct raw Zero in the worker.
Shared URL resolution must use `globalThis.location`, not `window`, because it runs in pages and
workers.

`MarkPushNotificationRead({ id })` is under `AuthRpcMiddleware` and always returns
`{ markedRead: true }`. It updates only an unread notification whose `member.userId` matches the
authenticated user, regardless of active workspace. Missing, foreign, and already-read IDs are
indistinguishable idempotent successes. Use `Clock` for `readAt`, sanitize database failures, and
queue dismissal only after an actual update. Scheduling failure is logged and ignored so the
committed read remains successful. A click for an ephemeral alert has no row and intentionally takes
no mark-read path.

`ReconcilePushNotifications({ ids })` is also user-wide and authenticated. It returns
`{ activeIds }`, containing only candidate IDs owned by the authenticated user whose rows remain
unread, unarchived, and unsnoozed. Missing, deleted, foreign, read, archived, and snoozed
notifications are absent. The dashboard enumerates only its own service-worker notifications and
closes IDs absent from the response. Ephemeral alert IDs are necessarily absent and are closed when
the dashboard opens or regains focus.

Keep the fallback page-created `Notification.onclick` behavior on the contextual Zero
`changeReadStatus` mutator for durable notifications. Ephemeral alerts have no row, so their page
click closes and navigates without invoking that mutator. The Push RPC exists specifically for
durable service-worker clicks.

## Zero wake-up

`zero.connection.connect()` alone does not wake a hidden/disconnected Zero loop because it remains
gated by `DocumentVisibilityWatcher`.

The pinned Zero patch exposes `wakeUp(options?)` through `@reintersect/zero-svelte`:

- it treats a runnable hidden page as visible and releases `waitForVisible`;
- default calls restart the normal hidden-tab disconnect timer, currently five minutes in the
  pinned Zero source;
- repeated default calls reset that timer;
- `wakeUp({ keepAlive: true })` keeps the current hidden period active until a real visibility
  cycle;
- a later visible-to-hidden cycle restores normal sleeping;
- stale wake timers must not hide an actually visible page;
- it is safe for closed clients and runtimes without `document`.

A worker cannot execute page Zero directly. It posts `{ type: "wakeUpZero" }`; a listener under
`ZeroProvider` calls the contextual `z.wakeUp()`. Fallback page-created browser-notification
delivery also calls `z.wakeUp()`.

Worker messaging is best effort for runnable hidden pages. It cannot make a hidden page visible or
force frozen/discarded page JavaScript to run. Because wake-up patches pinned Zero internals,
inspect the installed source on every Zero upgrade and retain focused watcher tests.

## Push store, context, and UX

- `PushNotificationsProvider` belongs in `(app)/+layout.svelte` immediately under `AuthGuard`,
  wrapping authenticated descendants. Do not put it inside `AuthGuard.svelte`.
- The provider creates exactly one `PushNotificationsStore`. `usePushNotifications()` only reads
  that context; it never creates a singleton, fallback, or second store.
- The store calls `useAuthContext()` and `useQueryClient()` itself during provider initialization.
  Do not pass an auth closure, query client, or dependency bag through callers.
- Public reactive class values use private rune-backed fields plus getters. Plain public readonly
  derived assignments do not reliably propagate to consumers.
- Let TanStack queries and mutations own data, pending, error, retry, and cancellation state. Do
  not add Promise queues, operation IDs, stale-operation tokens, duplicate mutable state machines,
  or browser-operation dependency interfaces.
- Define queries as direct object-returning closures: `createQuery(() => ({ ... }))`.
- Define feature RPC mutations inline with `createMutation(() => eq.mutationOptions({ ... }))`.
- Cache only a serializable subscription snapshot, not a live `PushSubscription`.
- Query keys are user-scoped. Reconcile freshly after provider mount and identity changes; never
  trust hydrated or cached synchronization state before the current browser check.
- Always mount `FallbackNotificationStream`. A client with a synchronized Push subscription
  ignores every stream event: the service worker owns display, and while the dashboard is actively
  focused the server-side presence gate suppresses Push entirely, so the live unread badge and
  notification list are the notification.
- A web dashboard without synchronized Push, and ToDesktop, use the fallback matrix: focused and
  active shows the in-app toast unless already reading that conversation; otherwise a page-created
  system notification, with an attention request when unfocused.
- On dashboard mount and every transition back to focused, enumerate root service-worker
  notifications, reconcile their IDs through `ReconcilePushNotifications`, and close every
  displayed notification absent from `activeIds`. Locally initiated read, archive, and read-key
  actions also close the exact IDs they already know immediately.
- Keep the notification-list permission card because it is the discovery surface. Show it only
  after current-user reconciliation completes successfully, or an explicit enable attempt makes
  the browser permission observable, and the confirmed permission is `"default"`. Checking,
  cached, or fallback state is not proof of missing permission.
- Settings expose checking/pending, unsupported, denied, disabled, subscribed, and error/retry
  states. Vertically center the status card with `items-center`.
- Keep one foreground toast path owned by the fallback stream. Do not display a foreground toast
  and a system notification for the same event.

## Logout

Use one `createLogoutMutation`; do not add a pass-through logout executor. The helper acquires
`useQueryClient()` and contextual `useZero()` internally. Authenticated consumers may inject the
shared push store's `unregisterCurrentDevice`; routes outside that provider use the context-free
unregister operation and never construct another push store.

Attempt cleanup in order: unregister the backend endpoint before browser unsubscribe, close Zero,
drop local Zero databases, sign out, reset queries (active observers must refetch — `clear()`
strands still-mounted screens on stale signed-in state), clear the desktop badge, then navigate.
Cleanup,
sign-out, and navigation failures are captured but do not strand the user in a retry-signout state.
While pending, disable the control and surrounding onboarding form, replace the back arrow with a
spinning `LoaderCircle`, and do not render logout error/retry copy.

## Troubleshooting

Trace the exact stage:

1. browser subscription exists;
2. backend attempted every applicable endpoint;
3. the service worker received `push`;
4. the payload parsed and validated;
5. `showNotification` resolved;
6. browser/OS display and click behavior completed.

Once the service worker logs the push event, browser transport worked. Investigate parsing,
`showNotification`, permission, `globalThis.isSecureContext`, browser policy, and OS display
instead of continuing to blame subscription or delivery. Use an origin where
`globalThis.isSecureContext` is true; the project's custom local origin may require HTTPS. Do not
mutate PWA registration or Vite configuration to chase an insecure-origin display failure.

## Required tests

- Whole-envelope SuperJSON, including `Date` round-trip and optional piggyback IDs.
- Shared constructor arguments, validation, exact-ID dismissal, and empty matchers.
- Subscription upsert/ownership transfer, expiry conversion, scoped idempotent unregister, and
  sanitized failures.
- Every endpoint attempted, 404/410 pruning, bounded concurrency, and parent-job failure isolation.
- Redis accumulation, seven-day TTL, atomic 16-ID popping, same-payload subscriber fanout, and read,
  archive, read-key, and delete-key scheduling conditions.
- Push-click ownership across workspaces, idempotent no-op cases, `readAt`, sanitized database
  failures, best-effort queueing, reconciliation ownership/filtering, credentialed NDJSON, and
  invalid-ID request skipping.
- One store per provider, shared descendant identity, identity-change reconciliation, fresh
  permission gating, enable/disable/retry, unregister ordering, focus reconciliation, and exact-ID
  local closing.
- Subscribed clients ignoring stream events; the unsubscribed/ToDesktop fallback matrix (active
  toast with already-reading suppression, idle/unfocused system notification, attention request);
  member-scoped focus presence, idle folding into the reported focus lease, skipped-Push dismissal
  preservation, stale-presence pruning, and Redis fail-open delivery.
- Worker unconditional visible display, client-lookup failure, piggyback cleanup, durable-only
  badge updates, ephemeral click behavior, and wake-up.
- Wake-up hidden-client wake, `keepAlive`, real visibility reset, stale-timer protection,
  service-worker messaging, and fallback delivery.

Regenerate the backend client after changing `PushRPC`, build owning packages before consumers that
read `dist`, run focused backend/worker/dashboard/zero-svelte tests and relevant typechecks/builds,
run Svelte autofix and Biome checks, and obtain an independent adversarial diff review for changes
crossing RPC, backend, worker, and service-worker boundaries.

## Do not resurrect

- Raw Zero or a Zero client/reexport in the service worker for click mark-read.
- A TODO-only click handler in place of the implemented authenticated Push RPC.
- Auth-closure injection into `PushNotificationsStore`.
- Provider ownership inside `AuthGuard.svelte`.
- Browser-operation dependency bags, manual Promise queues, operation IDs, or renamed equivalents.
- Removing the notification-list permission discovery card.
- Treating cleanup failure as a reason to keep the user signed in.
- A second service-worker registration or changes to the established PWA kit options.
- Ordinary JSON around a nested serialized `data` string.
- Removing required VAPID env imports, adding a public-key endpoint, or hand-declaring `$env` types.
- Treating a worker-received push as evidence that transport did not send.
- Awaiting `navigator.serviceWorker.ready` for settings reconciliation.
- Standalone dismissal pushes, silent push handlers, delivery acknowledgements, polling, per-device
  dismissal state, or a second notification stream protocol.
