---
name: reintersect-api-sdk
description: Contract-first guidance for Reintersect's customer API, document JSX runtime, SDK (client, app builder subpaths, testing kit and reintersect CLI), public backend handlers, API-key settings, and package publication. Use when creating, changing, debugging, or reviewing packages/api, packages/jsx, packages/sdk, apps/backend/src/public, apps/backend/src/routes/public, customer API-key settings, document submissions, SDK docs in docs-public, or their package docs.
---

# Reintersect API and SDK

Keep the customer surface semantic, strict on requests, forward-compatible on responses,
Effect-first, and independent from storage or editor implementation details.

## Start here

1. Read root `AGENTS.md` and the relevant pages under `docs/packages/`.
2. Run `node .agents/skills/reintersect-api-sdk/scripts/audit.mjs` before editing.
3. Classify the change as contract, document authoring, SDK, backend read/write, API-key
   settings, or publication work.
4. Read [architecture.md](references/architecture.md), then the relevant workflow in
   [change-playbooks.md](references/change-playbooks.md).
5. Load `effect-best-practices`. Load the Zero and Svelte skills when settings UI or its synced
   API-key data changes. Load `reintersect-apps` when the change touches the app platform behind the
   SDK (`@reintersect/api/apps`, installs, deliveries, reach, hosted runtime, agent tools).

## Non-negotiable rules

- `@reintersect/api` owns the exact private HTTP contract, strict request schemas,
  forward-compatible response schemas, semantic errors, middleware declarations, and generated
  client shape.
- `@reintersect/jsx` owns only the opaque authoring tree, JSX runtime, components, and renderer.
  It never imports the private API contract or exposes editor/storage terminology.
- `@reintersect/sdk` owns consumer inputs, transport mapping, Effect services/layers, document and
  asset orchestration, the Promise facade, the app stream client (`createReintersectStream`,
  Effect `ReintersectStream.make`), the app builder (`/app`, `/components`, `/recipes`, `/mcp` and
  their `/effect/*` twins), the testing kit (`/testing`, `/effect/testing`) and the `reintersect`
  CLI. Its packed output must not reveal `@reintersect/api` or the editor package.
- Customer packages, their docs and `docs-public/` never name the editor (`tiptap`, `prosemirror`,
  `JSONContent`). The SDK imports `@reintersect/tiptap` only from `package.json`, tests, generated
  files and the block-limits generator; block names, Lucide icons and `BLOCK_UI_LIMITS` reach it as
  generated mirrors that must match their tiptap sources byte for byte. The one runtime import is
  the server's validator and text projection: `package.json` `imports` maps `#blockCatalog` to
  `@reintersect/tiptap/isomorphic/blockUi/portable`, which `testing/structure.ts`, `testing/tree.ts`
  and `testing/warnings.ts` use so `reintersect check` and the testing kit report exactly what the
  server does. That module must stay free of editor, ProseMirror and DOM imports, types included;
  the audit fails a `dist` that names the editor engine.
- `@reintersect/jsx/schema` and `@reintersect/api/apps/runtime` are internal. Do not document them
  as customer entrypoints.
- In source and tests, a relative import may contain one segment after `./`, such as `./types.ts` or
  a directory index like `./errors`. Never use `../anything` or `./directory/file`; use the owning
  package export or configured alias instead.
- Backend public handlers own authentication, authorization, reference enrichment, conversion to
  storage, canonical validation, persistence, audit attribution, and side effects.
- Dashboard API-key reads query the existing Better Auth `apikey` table through Zero. Do not add a
  trigger-maintained projection table. Scope the Zero query by authenticated user, strictly decode
  member/access metadata, and explicitly copy only display fields into UI models.
- Public and SDK expected failures are direct semantic `Schema.TaggedError` leaves. Category unions
  group leaves; they do not wrap them in a generic error.
- Request schemas reject excess properties. Successful response DTOs drop additive unknown object
  properties recursively while continuing to reject missing fields, invalid known-field values,
  and unknown closed literals.
- Cursors are raw final-row database IDs. Resolve the anchor inside the same authorized collection
  and parent before applying the stable database ordering.
- API-key access is exactly `"read" | "readWrite"`; member scope is derived server-side.
- The authenticated `/v0` API has no HTTP idempotency contract. Do not add `Idempotency-Key`,
  replay state, leases, generated mutation keys, or automatic retries for create, update, or
  upload. Reads may use a bounded, jittered retry schedule.
- App stream events are the one exception. Webhooks (`/hooks/{streamId}/{token}`, outside `/v0`)
  accept `idempotency_key` in the body, derived from `X-GitHub-Delivery` on the `/github` route,
  and the app-token `POST /v0/streams/events` (`client.streams.sendEvent`) accepts
  `idempotencyKey` in the body; both store the first answer for 24 hours. The SDK stream clients
  forward the caller's key, make one attempt and never retry. The webhook client needs no API key
  because the URL is the credential. It rejects file, image, and mention nodes locally. The audit
  exempts `stream*` sources (`packages/api/src/schemas`, `packages/api/src/apps`, `packages/sdk/src`)
  and stream-titled doc sections from the ban, and
  `packages/api/src/apps/manifest*`, where `idempotent` is an MCP-style action hint, not HTTP replay.
- Promise code belongs only at explicit customer or platform adapters. The audit lists them
  (`PROMISE_BOUNDARIES`: the Promise facade, app fetch and Node adapters, delivery signing, CLI
  platform and bundler, MCP token verification, testing kit entry points). A new adapter is a
  reviewed change to that list, not a workaround. Cancellation and defects reject at the Promise
  facade; modeled failures use `{ data, error }`.
- Target 200 lines per production file. In the audited roots a file above 200 lines warns and a file
  above 250 lines fails, except `apps/backend/src/routes/` resource modules that co-locate one static
  HTTP handler group. Review those by whether handlers remain linear compositions of smaller domain
  operations; do not split each handler into its own file merely to satisfy the numeric gate.
- Do not add compatibility branches for unshipped behavior. Shipped compatibility requires
  evidence, an owner, a removal condition, and focused tests.

## Verification

Follow [testing.md](references/testing.md). For cross-cutting changes, require an independent,
adversarial review before handoff.
