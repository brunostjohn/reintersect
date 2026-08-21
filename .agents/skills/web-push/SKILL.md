---
name: web-push
description: Reintersect Web Push conventions for VAPID subscriptions, notification payloads and delivery, service-worker display and clicks, dismissal reconciliation, dashboard Push UX, and Zero wake-up. Use when changing or diagnosing any browser notification transport behavior.
---

# Web Push

Web Push crosses browser, dashboard, RPC, backend, worker, Redis, database, and service-worker
boundaries. Inspect the current end-to-end path before changing one layer. Load `notifications` for
definition/persistence semantics, `zero-frontend` for page lifecycle, and the Svelte skills for UI.

## Runtime boundary

Load `dev-stacks` before starting applications, services, or browser tests. Begin with:

```sh
pnpm stack status --json
```

Use only the lifecycle and HTTPS/PWA commands defined by `dev-stacks`. Do not invent ports, start a
second service-worker registration, run independent Compose, or change PWA registration to work
around an insecure origin.

## Route the task

| Need | Read |
| --- | --- |
| Serialization, size projection, endpoint delivery, pruning, or focus-presence gating | `references/payload-and-delivery.md` |
| Register/unregister RPCs, settings/store state, fallback display, provider ownership, or logout | `references/subscriptions-and-dashboard.md` |
| Worker Push/click events, authenticated mark-read/reconciliation, or Zero wake-up | `references/service-worker-and-zero.md` |
| Read/archive/delete dismissals, Redis accumulation, or end-to-end test coverage | `references/dismissals-and-testing.md` |

For an unlisted Push task, trace the current path first, then open only the reference owning the
first affected boundary.

## Non-negotiable invariants

- Authenticate subscription and notification RPCs; derive user/workspace ownership on the server.
- Never expose or log subscription endpoints, auth keys, p256dh keys, VAPID secrets, cookies, or
  raw private notification payloads.
- Serialize the shared envelope once and validate at the worker boundary.
- Require `organizationId` on delivery decode. Writers keep notification fields flat and add the
  routing field without duplicating it on the persisted notification row.
- Every valid user-visible Push displays a notification. Do not send silent cleanup Pushes.
- Keep durable creation separate from best-effort Push delivery.
- Suppress Push only through the established member-scoped focused-presence contract.
- Use exact durable notification IDs for dismissal propagation.
- Keep service-worker click navigation independent from best-effort mark-read failure.
- App-update flow (`SKIP_WAITING`, `controllerchange`, update reloads) is owned by
  `apps/dashboard/src/lib/updates`; never add a competing reload or skip-waiting path in worker or
  push code.
- Do not construct raw Zero or the dashboard runtime in a service worker. Wake page Zero through
  the established message bridge.
- Treat ephemeral alerts as transport-only: no durable row, unread count, archive state, or
  mark-read RPC.
- Compatibility branches require evidence of a deployed consumer or persisted worker, an owner, a
  removal condition, and coverage for both paths.

## Diagnose by observed boundary

1. Confirm a browser subscription exists.
2. Confirm the authenticated backend selected and attempted it.
3. Confirm the service worker received the Push event.
4. Confirm payload parse and schema validation.
5. Confirm `showNotification` completed.
6. Confirm browser/OS display and click behavior.

Do not repeat a generic transport explanation after a later boundary has been observed. Once the
worker logs receipt, investigate worker/display policy rather than subscription delivery.

## Completion

- Run focused tests at every changed boundary and the owning typechecks/builds.
- Regenerate the backend RPC client when the Push RPC contract changes.
- Run Svelte inspection/autofix for dashboard changes.
- Use the worktree's isolated stack for browser and service-backed validation.
- Obtain an independent adversarial diff review when a change crosses three or more architectural
  modules.
- Report durable creation, realtime publication, Push acceptance, browser display, and click
  behavior as separate evidence.
