---
name: notifications
description: Reintersect notification definitions, recipient selection, durable inbox rows, digests, ephemeral alerts, and read/delete keys. Use when adding, changing, testing, or debugging background-job notifications. Load web-push as well for browser delivery, subscriptions, service workers, or dismissal transport.
---

# Notifications

Use this skill for the notification-definition and persistence boundary. Inspect the current
factory, types, registry, and nearest notification before designing a change:

- `apps/background-jobs/src/lib/notifications/createNotification.ts`
- `apps/background-jobs/src/lib/notifications/createNotificationEpisode.ts`
- `apps/background-jobs/src/lib/notifications/types.ts`
- `apps/background-jobs/src/notificationsList.ts`
- `apps/background-jobs/src/notifications/`

Do not copy schemas, interfaces, or registry inventories into skill prose. Current source is the
contract.

## Route the task

| Need | Read |
| --- | --- |
| Add or change a durable notification definition | `references/definition-contract.md` |
| Add or change a digest or ephemeral alert | `references/digests-and-ephemeral.md` |
| Test, register, or diagnose a notification | `references/testing-and-troubleshooting.md` |
| Evaluate or tune a notification prompt, model, corpus, judge, or generated summary | Load `ai-evals` |
| Browser subscriptions, VAPID, Push payloads, service workers, display, clicks, or dismissal transport | Load `web-push` |
| Queue definitions, schedules, retries, or worker registration | Load `background-jobs` |

For an unlisted notification task, start with `references/definition-contract.md` and the nearest
current implementation.

## Stable invariants

- Define ordinary notifications with `createNotification` and grouped notification episodes with
  `createNotificationEpisode` from `#lib/notifications/index`.
- Decode queue payloads with an exact Effect Schema owned by the definition.
- Resolve recipients from trusted payload/context and current data. Never accept recipients or
  workspace scope as unchecked caller authority.
- Exclude the actor when the product event should not notify its initiator.
- Return the complete current `Notification` shape. Prefer `NotificationKeys` from
  `#notifications/utils` for canonical read/delete keys.
- Keep recipient selection, content construction, persistence, realtime publication, and Web Push
  on the shared factory path. Do not invent a parallel notification protocol.
- Register every new definition in `apps/background-jobs/src/notificationsList.ts`.
- Use Effect services and typed failures. Preserve the worker's retry boundary; do not swallow a
  definition failure to make the job appear successful.
- Render the in-app banner through `GlobalNotificationDisplay` on a full-width `top-center` sonner
  list, with the toast element itself full width and its surface classes neutralised. A banner
  narrower than its list stacks diagonally, and one wider than its list paints a full-width band.
- Don't alert someone who is already looking at the thing. A circle chat notification drops
  viewers in `filterAlertRecipients` with `withoutChatViewers` or `withoutChatMessageViewers`
  (`notifications/circleChat/viewers.ts`); a DM one checks `isRecipientViewingConversation`. The
  row and Activity item still follow the read marker.
- Keep secrets, endpoints, document bodies, and raw private payloads out of logs and spans.
- Keep notification fields flat in the published transport envelope and add `organizationId` for
  workspace routing. Derive it from the recipient member when delivering; do not duplicate it on
  the persisted notification row. Readers require `organizationId` so every delivery routes to the
  recipient workspace.

## Activity items

Every notification kind with an Activity placement records an `ActivitySignal`, and Activity keeps
one `ActivityItem` per member and subject, which Activity and Home read. See
`docs/architecture/notifications.mdx` ("Activity and Home").

- A new kind passes `activity: <builder>` to `createNotification` or `createNotificationEpisode`.
  Write the builder under `apps/background-jobs/src/activity/signals/`, owned by the producing
  domain: subject, occurrence key from the domain (never a notification id), placement, read and
  reply snapshots, watching members, and a request identity when the member is asked to act. Add
  a focused builder test. A kind with no builder writes no Activity and never pushes.
- The row reducer (`admitActivitySignal`, `applyActivityDomainAct`) is the only thing that computes
  a row. Never write `ActivityItem` rows from a definition, and never settle Activity by deleting a
  notification.
- Settle a request through its owning action with a typed act: `applyActivityActs` (or the
  `resolveMemberRequest` / `resolveRowRequests` helpers, which settle only identities the action
  owns and read only the actor's row) inside a Zero mutator,
  `resolveActivityRequest` or `resolveMemberActivityRequest` in the backend and worker. When a
  subject ends without the member acting (a call ends, a new agent run starts, access goes), the
  producer cancels through `activity/cancelRequests.ts` or the `cancel-activity-requests` job.
- Web Push and Expo fire only for members the recorded signal placed in a needs-you subject;
  digests and deferred deliveries pass `NO_ACTIVITY_PUSHES`.

## Handoff

Report the definition kind, its Activity signal builder (or why it has none), registry change, recipient rules, read/delete behavior, transport
impact, and exact focused tests. If Push behavior changed, report the additional `web-push`
validation separately.
