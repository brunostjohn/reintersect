---
name: rivetkit
description: RivetKit backend and actor-runtime guidance for registries, state, actions, connections, queues, workflows, lifecycle, debugging, testing, and deployment. Use when changing existing Rivet actors or when the user explicitly chooses an actor-based design.
---

# RivetKit

Use RivetKit for long-lived stateful entities and realtime coordination when actor identity,
lifecycle, locality, or serialization is part of the domain. Do not introduce actors merely because
a workflow is asynchronous or might scale; ordinary Effect services, database transactions, and
background jobs remain the default when they fit.

Inspect current repository actors, package manifests, the pinned RivetKit patch, and neighboring
tests before using bundled examples. Never hard-code or install a version from this skill.

## First decisions

1. Identify the actor's stable domain identity and key.
2. State why an actor is better than the existing service, transaction, or job boundary.
3. Bound persistent state and choose the correct storage mechanism.
4. Define authorization for actor lookup, creation, actions, and connections.
5. Decide concurrency and ordering from current guarantees, not hypothetical scale.
6. Choose the repository's established runtime/registry mode.

Avoid both one actor for the whole application and one actor per stateless request. Prefer one
focused actor per durable domain entity or coordination boundary.

## State selection

| Need | Use |
| --- | --- |
| Small bounded serializable state used on most actions | `c.state` |
| Larger or variably growing key/value data | `c.kv` |
| Relational queries, indexes, joins, or aggregation | `c.db` |
| Reconstructable, non-serializable, or truly transient runtime objects | `c.vars` |

Anything that must survive sleep, restart, crash, or deployment cannot live only in `c.vars`.
Reconstruct transient handles from persisted definitions during lifecycle startup.

## Route the task

Open only the relevant generated reference.

| Need | Read |
| --- | --- |
| Actor keys, input, state, KV, SQLite, or ephemeral vars | `reference/actors/keys.md`, `reference/actors/input.md`, `reference/actors/state.md`, `reference/actors/kv.md`, `reference/actors/sqlite.md`, or `reference/actors/ephemeral-variables.md` |
| Actions, events, connections, or actor-to-actor calls | `reference/actors/actions.md`, `reference/actors/events.md`, `reference/actors/connections.md`, `reference/actors/communicating-between-actors.md` |
| Queues, workflows, scheduling, lifecycle, or destruction | `reference/actors/queues.md`, `reference/actors/workflows.md`, `reference/actors/schedule.md`, `reference/actors/lifecycle.md`, `reference/actors/destroy.md` |
| Authorization, access control, CORS, or low-level handlers | `reference/actors/authentication.md`, `reference/actors/access-control.md`, `reference/general/cors.md`, `reference/actors/fetch-and-websocket-handler.md` |
| Concurrency, limits, patterns, versions, or errors | `reference/actors/scaling.md`, `reference/actors/limits.md`, `reference/actors/design-patterns.md`, `reference/actors/versions.md`, `reference/actors/errors.md` |
| Debugging or tests | `reference/actors/debugging.md`, `reference/actors/troubleshooting.md`, `reference/actors/testing.md` |
| JavaScript client use | Load `rivetkit-client-javascript` and inspect `reference/clients/javascript.md` |
| Registry/runtime configuration | `reference/general/registry-configuration.md`, `reference/general/runtime-modes.md`, `reference/general/actor-configuration.md` |
| Deployment or self-hosting | Open only the matching `reference/connect/` or `reference/self-hosting/` guide after deployment is requested |
| Raw management HTTP API | Inspect `openapi.json` only for the exact endpoint needed |

Generated references can lag the installed package. Resolve differences in favor of repository
source, types, patches, and tests.

## Implementation rules

- Keep actor definitions focused and statically registered.
- Validate external input and authorize before exposing state or invoking actions.
- Keep state bounded; move growing histories or queryable collections to KV/SQLite.
- Model real ordering needs with the actor's queue/workflow primitives. Do not serialize unrelated
  actions by default.
- Let defects fail visibly. Catch only at a real recovery, cleanup, translation, or observability
  boundary.
- Preserve typed errors and current Effect integration at repository adapters.
- Acquire resources in lifecycle hooks and release them through the matching cleanup boundary.
- Never log credentials, connection tokens, private state snapshots, or inspector authorization.

## Debugging

Trace registry resolution, actor key, runtime status, initialization, action/connection request,
state transition, and persistence separately. Use established local tooling and `dev-stacks` for
service-backed execution. Production inspector access requires explicit authorization and secret-safe
handling.

When reporting an unresolved upstream issue, include symptoms, runtime and installed version,
deployment mode, minimal relevant code, logs with secrets removed, and attempted fixes.

## Validation

- Test key stability, creation input, authorization, state persistence across restart, and
  lifecycle cleanup.
- Test concurrent actions at the guarantee the feature actually requires.
- Test queues/workflows across retry or restart when they own durable progress.
- Run the owning package tests and typecheck, then service-backed integration through `dev-stacks`
  when needed.
- Verify deployment metadata or health only when deployment work is in scope.
- Report what was verified locally versus in a deployed runtime.
