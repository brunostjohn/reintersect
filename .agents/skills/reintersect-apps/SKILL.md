---
name: reintersect-apps
description: Map, contracts, rules and traps for the Reintersect apps platform behind the SDK. Use when creating, changing, debugging or reviewing app registry and installs, consent and reconsent, deliveries (interactive, lifecycle outbox, dev relay), the app reach rule, app blocks (storage, rendering, actions, audience, tallies, Connect mirrors), app references, app events, /v0 app endpoints, the hosted runtime (apps/app-runtime), deploy tokens and the GitHub Action, agent app and MCP tools, approvals, MCP connectors, or the agent app builder. Not for SDK-only API shape or package publication (use reintersect-api-sdk).
---

# Reintersect apps platform

Apps add blocks, references, message actions, events, routes and MCP servers to Reintersect. The SDK
side is `reintersect-api-sdk`; this skill is the platform that stores, installs, calls and renders
them. Everything is behind the `integrations` PostHog flag.

## Start here

1. Read `docs/architecture/apps-platform.mdx`, then the page for the area you touch:
   `app-reach`, `app-deliveries`, `app-hosted-runtime`, `agent-tool-approvals`, `app-agent-builder`
   (all under `docs/architecture/`), `external-references.mdx#app-references`,
   `connect.mdx#app-blocks-in-connected-circles`, `search.mdx#app-objects`, `mcp.mdx`.
2. Find the wire shape in `@reintersect/api/apps` before reading any implementation. It is the
   contract; backend, worker, SDK and runtime all decode it.
3. Load `effect-best-practices`, plus `zero-queries`, `zero-mutations`, `background-jobs`,
   `product-analytics` or `app-copy` as the change requires.

## Where things live

| Area | Code |
| --- | --- |
| Wire contract | `packages/api/src/apps/**` (`/apps`), `packages/api/src/apps/runtime/**` (`/apps/runtime`, internal) |
| Domain services | `packages/effect/src/services/apps/{registry,signing,delivery,devRelay,blocks,references,reach,runtime,builder}`, `services/mcp/{client,oauth}`, `services/agentEnvironmentEncryption/appSecrets.ts` |
| Backend | `apps/backend/src/apps/{registry,install,deploy,blocks,references,events,publishRequests,runtime,devRelay,tooling,builder}`, `src/public/apps/*` + `src/routes/public/*` (`/v0` app endpoints), `src/agentApprovals`, `src/mcpConnectors` |
| Worker | `apps/background-jobs/src/apps/{delivery,events,memories,registry,blocks}`, `src/ai/tools/{integrations,appBuilder}`, `src/ai/approvals`, `src/connect/blocks`, `src/jobs/meilisearch/*AppObject*` |
| Block UI | `packages/tiptap/src/isomorphic/blockUi/**` (catalog, `rules.ts`, `limits.ts`, projection), `isomorphic/integrationBlock/**` (the document atom), `server/sharedBlockTree.ts`, `server/slack/integrationBlockCard.ts`; renderer in `packages/tiptap-svelte` |
| Dashboard | `routes/(app)/settings/developer/apps/**`, `routes/(app)/dev/[appId]` (playground), `routes/(app)/apps/install`, `settings/workspace/integrations/**`, `lib/components/editor/adapters/integration*`, `lib/components/agents/{approvals,appBuilder}`, `lib/components/apps` |
| Data | `packages/database/prisma/{apps,appPublishRequests,mcp}.prisma`, `src/dbObjects/{appsShape,connectCapture}.ts`; Zero queries in `packages/zero/src/queries/{apps,appInstalls,integrationBlocks,integrationBlockMirrors,connectorResources}.ts` |
| Hosted runtime | `apps/app-runtime` (dispatcher + gateway Workers) |
| Deploy tooling | `packages/deploy-action`, `packages/create-reintersect`, `sandbox/skills/reintersect-app-builder` |
| Customer docs | `docs-public/` (Mintlify) |

## Rules

- **Reach.** Every surface that reads from or writes to a circle on an install's behalf goes through
  `appReachesCircle` / `appInstallReachesCircle` (`services/apps/reach`). Workspace installs reach
  public circles and private circles with a `circle.invited` row; dev installs reach their
  developer's circles; nothing reaches a circle with `external` set. Unreachable answers as not found.
  Notifications use `appMayNotify`.
- **Scopes and reach are both required.** A scope never widens reach, and reach never grants a scope.
- **Deliveries.** Interactive exchanges go through `AppInteractiveDeliveries` (5 second deadline, one
  attempt, recorded). Lifecycle events are written with `enqueueAppLifecycleDelivery` inside the
  producer's transaction; never send them inline. Only `block.action` may defer with `202`.
- **Tokens.** Install tokens (1 hour), interaction tokens (15 minutes, one block) and call tokens are
  ES256 JWTs from `AppTokenIssuer`. Hosted apps never see the client secret or an install token; the
  gateway injects credentials for the API host only, after checking install, app and version.
- **Secrets.** Seal every app secret with `AppSecretsEncryption` and a per-purpose AAD. Never log
  tokens, secrets, env values, delivery bodies or signed URLs; annotate spans with ids only. A new
  sealed column needs a reseal helper beside its seal and open and a table in the
  `encryption-key-rotation` backfill, or the next key rotation strands it.
- **Block trees.** Validate app output with `validateBlockUiDocument` (structure rules, limits,
  reserved nodes) before storing. Audience parts move into slots and are filtered per viewer on the
  server; projections for agents, notifications and search skip them. Images are rehosted.
- **Read-only actions** keep only `notice`, `fieldErrors`, `openUrl`, `options`
  (`readOnlyActionResult`).
- **Agent tools.** Gate with `requireToolApproval`: dev installs always, app actions unless a workspace
  install's action is read-only with no `input` and not destructive, MCP tools by connector policy.
  Unattended turns drop gated tools. Fence app and MCP text with `untrustedContent`.
- **Access widening.** Any change to scopes, events, egress hosts or MCP access must flow through the
  access digest (`appAccessGrants`, `widenedAppAccess`) so installs wait for reconsent.
- **Failures.** Domain code raises leaf errors and never classifies by tag strings. `/v0` app
  handlers in `routes/public/*` sanitize once with `sanitizeAppApiFailures(<endpoint error union>)`
  (`#public/apps/failures`): the endpoint's own errors pass, `AppApiUnavailableFailure` answers 503,
  anything else 500. RPC boundaries classify with `Schema.is` over imported error classes
  (`messageActionFailureReason`, `dispatchFailureReason`) and log through `logRpcFailure`.
- **Shared rules.** Live installs are `LIVE_APP_INSTALL_STATUSES` / `isLiveAppInstall` /
  `isUsableAppInstall`, admins are `isAdminRole`, event subscriptions are `manifestSubscribesTo`,
  `/v0` rate limits go through `consumeTokenBudget` (`#public/rateLimit`), and `appObjects` search
  visibility is `appObjectsAccessFilter` (the Cmd+K tenant rule and agent search both use it). Do
  not respell them.
- **Analytics.** Capture at the committed boundary on the server (`app_*`, `integration_*`, `mcp_*`,
  `agent_tool_*`); the event list is in `docs/architecture/apps-platform.mdx`.
- **Scaffold releases.** Raise `version` in `packages/create-reintersect/package.json` in any pull
  request that changes create-reintersect, `packages/deploy-action/src/workflow.ts` or the SDK
  version. npm only gets a new scaffold on a new version, and the PR check fails without one.

## Schema and migrations

1. Edit the domain `.prisma` file. Decide Zero exposure: add secret or server-only tables to
   `excludeTables` in `schema.prisma`; add Zero permissions and queries for synced ones. A synced
   table also joins the `reintersect_zero` publication, so append its `ALTER PUBLICATION` with
   `db:objects:migration <name> --append <folder>` onto the migration that creates the table
   (`dbObjects.test.ts` fails until you do).
2. Classify every new table in `apps/backend/scripts/snapshot/manifest.ts` (a scoped export query or
   `EXCLUDED_TABLES`); `manifest.test.ts` fails otherwise.
3. Generate the migration with `prisma migrate diff` against a migrated check database rather than
   `migrate dev`, and keep backfills out of migrations that also rename or index large tables.
4. CHECKs, partial unique indexes and triggers live in the `src/dbObjects` registry (for apps:
   `appsShape.ts`, `connectCapture.ts`) and ship through `db:objects:migration`, which also refreshes
   `reference.json`. Prisma-built test and dev databases never see hand-written SQL.
5. Regenerate clients (`db:generate`) only when no suite is running in the tree, and use the
   `dev-stacks` skill for anything that needs Postgres.

## Traps

- `connectorResources.byRef` matches `Integration` rows by `externalRef` only; a url match could pick
  another install's record.
- Delivery transport picks the dev relay for a dev install of a self-hosted app, or of a hosted app
  whose version has no bundle; with no relay connected the delivery fails with `AppDevServerOfflineError` rather than falling back.
- Hosted production publishes deploy before they publish (`registry/hostedPublish.ts`); do not
  promote a version before its script exists.
- Claude Code and Codex conversations get the current tool set on every turn, so app tools added
  mid-conversation reach them; Codex starts a new thread whenever its tools change.
- Local Meilisearch lacks `appObjects` until `meili:setup` runs again; tenant tokens are cached under
  `MEILISEARCH_SEARCH_RULES_VERSION`, so bump it when rules change.
- Changing a callback contract between backend and `apps/app-runtime` needs both deployed together.
- Workers for Platforms disables `connect()` under the namespace's outbound Worker, so a published
  version whose `egress` has a socket destination (`tcp://`, `tls://`, `postgres://`) runs from its
  R2 bundle as a Dynamic Worker (`bundle` on its dispatch or inbound target, env from
  `version-env`). The gateway does TLS for sockets; workerd refuses app-side TLS on a forwarded
  `connect()`.
- Command and message action dispatch (create, deliver, settle, capture) runs in a daemon fiber the RPC
  joins; keep it detached, or a caller that disconnects strands the run in `Running`. A reply that finds
  the run settled through `respond` settles `Superseded` (no analytics, no outcome);
  `failAppInvocation` returns whether it failed the run. An update while the run is still `Running` is
  `ReintersectAppInteractionPendingError` (retried by the SDK); one to an unanswered `Deferred` run is
  `ReintersectAppInteractionExpiredError`. `expire-stuck-app-invocations` fails stale runs every minute.
- An agent's `TryAppPreview` run is an `AppInvocation` with no `teamId` and no `partnerMemberId`
  (`isAppPreviewTry`). Its answers and updates stay private and are never placed, even when the app
  answers publicly, and the stuck-run sweep skips the member-facing failure events for it. Keep both
  columns set on every real invocation.
- A backend restart still kills that fiber. `expire-stuck-app-invocations` (every minute) fails
  `Running` runs older than the 30 second deadline plus 60 seconds and `Deferred` runs past
  `expiresAt` as `timeout` through `failAppInvocation`, capturing the `*_failed` event only when it
  moved the run. End runs through `failAppInvocation`, never a raw status write.

## Verification

Run the narrowest package tests for the touched modules first (`packages/effect` app services,
`apps/backend` app routes, `apps/background-jobs` apps and tools, `packages/tiptap` block UI), then
widen by risk. Service-backed tests need `pnpm stack`. When customer behaviour changes, update
`docs-public/`, run `mint validate` and `mint broken-links` there, and run
`node docs-public/scripts/check-sdk-imports.mjs` from the repository root; update the matching `docs/` page and run `mint validate` in `docs/`. Changes that
cross three or more modules need an independent adversarial review.
