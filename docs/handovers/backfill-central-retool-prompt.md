---
title: "Backfill Central Retool handoff"
description: "Ready-to-paste instructions for building the generic Backfill Central operations app."
---

# Retool agent handoff: Backfill Central

Build an internal Retool app named **Backfill Central**. The backend is implemented in Reintersect's worker. Use the existing authenticated Retool RPC resource; select its deployed environment. Do not implement backfill logic, access the database directly, or create a query for each backfill. Every definition must work through the same seven RPCs below. If they are unavailable, report that the database migration and worker deployment are prerequisites.

## Product

Create a compact operations interface with:

1. A catalog of backfills, descriptions, and completion criteria.
2. A configuration form with **All product data**, **One workspace**, and **Selected workspaces** scope choices. Workspace selectors search and paginate; show name, slug, and ID. One workspace is the same API scope as a one-element selection.
3. Parameters rendered from each definition's JSON Schema. Honor types, required fields, defaults, descriptions, bounds, arrays, enums and nested objects; resolve local schema references. Empty schemas need no parameter controls. Keep a validated JSON editor for schema shapes the form cannot render.
4. Optional **Preview** and **Start run** actions. Preview discovers candidates and records known skips; it does not execute primary work or guarantee the exact eventual write count. Starting after preview creates a separate run with a fresh cutoff. Display a scope/parameters/throughput summary before executing; make all-product scope conspicuous. Preview is optional.
5. A paginated run history with definition, mode, status, scope, requester, creation/start/finish times and filters for definition, workspace, mode and status.
6. A run detail panel with progress, workspace counts, filtered/paginated records, failure codes, recent audit events, and controls returned by the backend. Distinguish queued work from actual completion.

Do not hardcode the catalog or show a button for each definition. New definitions must appear on catalog refresh without changing this app.

## RPC transport

Each function accepts **one required JSON argument called `request`**. Bind an object to it, not a JSON string. Examples below show the full arguments object.

Successful responses are `{ "success": true, "data": ... }`. Expected failures are `{ "success": false, "error": { "code": "...", "message": "...", "runId": "optional existing run" } }`. Handle transport failures separately. Never interpret an error envelope as success.

Run changes require the authenticated Retool caller's email in RPC context. The backend supplies the audit identity from that context. Never add `requestedBy`, `actor`, or user identity to the request.

### 1. ListBackfills

Arguments: `{ "request": {} }`.

`data` is an array of `{ id, version, title, description, completion, parameterSchema, limits }`.
`limits` contains `concurrency` and `itemsPerMinute`, each `{ min, max, default }`.

Initial definitions are `page-renders`, `image-transforms`, `video-file-nodes`, `failed-video-ingests`, and `agent-memory`. All currently have empty parameter schemas except `agent-memory`, whose `includePosts` and `overrideFeatureGates` booleans both default to false. Use returned metadata as the authority. The override only changes feature gating for that run; privacy, deleted-source and forgetting protections still apply.

### 2. ListBackfillWorkspaces

Arguments: `{ "request": { "search": "acme", "limit": 50 } }`.
Optional `search`, `after`; `limit` defaults to 50, range 1–100.
`data`: `{ items: [{ id, name, slug }], nextCursor: string | null }`.
Pass the returned cursor as `after` for the next page. Reset pagination when search changes.

### 3. StartBackfillRun

```json
{
  "request": {
    "backfillId": "agent-memory",
    "mode": "preview",
    "scope": { "kind": "workspaces", "workspaceIds": ["workspace-id"] },
    "parameters": { "includePosts": false, "overrideFeatureGates": false },
    "limits": { "concurrency": 2, "itemsPerMinute": 60 },
    "requestId": "a-new-client-generated-uuid",
    "note": "Optional operator note"
  }
}
```

For execution, set `mode` to `execute`. All-product scope is exactly `{ "kind": "all" }`, without `workspaceIds`. Workspace scope requires a nonempty array of real workspace IDs. `parameters` is required; send `{}` for no parameters. `limits` and `note` are optional. Concurrency must stay within catalog bounds; items/minute is 1–600. Note length is at most 2,000 characters. Request ID length is 1–128.

`data`: `{ runId, status }`. Open that run immediately. Generate a request ID once per intentional action and retain it across network retries/double-clicks. The same ID with identical inputs returns the same run; changed inputs require a new ID. Disable the initiating button while its request is in flight.

### 4. ListBackfillRuns

Arguments: `{ "request": { "limit": 50 } }`.
Optional filters: `backfillId`, `workspaceId`, `mode`, `status`; optional `after`, `limit` 1–100.
`data`: `{ items, nextCursor }`, newest first.

Each item contains `id`, `definitionId`, `definitionVersion`, `mode`, `status`, `scopeKind`, `workspaceIds`, `requestedBy`, `note`, `createdAt`, `startedAt`, `finishedAt`, `retryOfId`, `discoveryComplete`, `errorCode`. A workspace filter includes all-product runs.

### 5. GetBackfillRun

Arguments: `{ "request": { "runId": "run-id" } }`.

`data` contains:

- `id`, `definitionId`, `definitionVersion`, `mode`, `status`, `scope`, `parameters`, `cutoff`, `limits`.
- `discoveryComplete`, `total`, `counts`, `workspaces`.
- `requestedBy`, `note`, `createdAt`, `startedAt`, `finishedAt`, `heartbeatAt`, `retryOfId`.
- `errorCode`, `errorMessage`, `availableActions`, `events` (most recent 50).

`counts` has `pending`, `running`, `waiting`, `succeeded`, `skipped`, `failed`, `cancelled`. `total` is null until discovery finishes: show “Discovering records” and counts, not an invented percentage. Afterwards, progress is terminal records / total; zero-record completed runs are complete. `waiting` means a started record is waiting for primary processing, not untouched work.

`workspaces` is an array of `{ workspaceId, counts }`; absent counts are zero. Shared member avatars can belong to multiple selected workspaces. Their workspace counts overlap, so do not sum workspace rows to compute the run total.

### 6. ListBackfillRunItems

Arguments: `{ "request": { "runId": "run-id", "status": "failed", "limit": 50 } }`.
Optional `status`, `workspaceId`, `after`, `limit` 1–100.
`data`: `{ items, nextCursor }`.
Each item has `id`, `key`, `target: { kind, id, workspaceIds }`, `status`, `attempt`, `metrics`, `errorCode`, `errorMessage`, `startedAt`, `finishedAt`. Target source contents and internal checkpoints are deliberately absent. Display IDs and safe errors; do not manufacture source previews.

### 7. ControlBackfillRun

Basic arguments: `{ "request": { "runId": "run-id", "action": "pause" } }`.
Actions are `pause`, `resume`, `cancel`, `retry_failed`, `update_limits`. Show only `availableActions` returned by `GetBackfillRun`.

- Updating limits requires both fields: `{ "request": { "runId": "run-id", "action": "update_limits", "limits": { "concurrency": 1, "itemsPerMinute": 30 } } }`.
- Retry failures requires a new stable request ID: `{ "request": { "runId": "run-id", "action": "retry_failed", "requestId": "a-new-client-generated-uuid" } }`.
- `data` is `{ runId, status }`. Retry returns a **new run ID** linked to the original; navigate to it. Original history stays unchanged. Other actions return the same run ID.

## State and operation rules

Run states: `queued`, `running`, `pausing`, `paused`, `cancelling`, `cancelled`, `completed`, `completed_with_errors`, `failed`. Terminal states are the last four. A record failure does not stop unrelated records. `completed_with_errors` means discovery/processing finished with failed records. `failed` means the runner could not continue; show its safe error and available recovery action. If discovery was incomplete, retrying failed records covers only already-discovered IDs; a new ordinary execution run is needed to discover the remaining dataset.

Pause/cancel stop admission of new records. Already-started records finish primary processing, so `pausing`/`cancelling` can take time. Cancellation does not undo outputs. Lowering concurrency does not interrupt already-started work. Items/minute controls record admission, not each database/provider operation within a record. Queue congestion may make actual throughput lower.

Only one unfinished **execute** run per definition is allowed, including paused runs. Previews and other definitions can coexist. On `BackfillConflict` with a `runId`, offer to open the existing run. On a control conflict, refresh detail. On `BackfillVersionMismatch`, explain that this definition changed and a new run is required. On `BackfillUnavailable` or transport failure, retain the action's request ID for retry. Show `BackfillInvalidRequest`/`BackfillNotFound` messages directly as safe operational errors.

Completion tracks actual primary outputs: persisted page renders, image variants/eligible captions, rewritten and playable videos, or persisted memory source windows. Search indexing, memory profile refreshes and video transcripts may finish later. Queuing a child job alone is not completion.

Poll visible active run details every 2–5 seconds and history less frequently. Stop polling terminal runs, suspend when hidden, prevent overlapping requests, and discard responses for previously selected runs. Refresh after every action; do not optimistically claim pause/cancel/completion.

Use the existing Retool resource permissions. Do not place RPC tokens or direct infrastructure credentials in the app. Preserve loading, empty, error and populated states, keyboard access, clear labels and confirmation for cancellation/all-product execution. No app-specific product analytics are required for these internal operational controls; the backend preserves memory completion analytics.

## Acceptance checks

Verify through the real resource in the selected environment: dynamic catalog/parameter defaults; paginated workspace search; one and multiple workspace scope; preview without execution; repeated start with the same request ID; conflict linking; progress while discovery is incomplete; pause/resume and cancel while work is active; limit changes; failed-record filtering; retry creating a linked run; safe error rendering and refresh after conflicts. Use a deliberately small workspace for execute checks and obtain the operator's chosen target before running it. Do not run an all-product backfill as a UI smoke test.
