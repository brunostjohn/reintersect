---
name: reintersect-api-sdk
description: Contract-first guidance for Reintersect's customer API, document JSX runtime, SDK, public backend handlers, API-key settings, and package publication. Use when creating, changing, debugging, or reviewing packages/api, packages/jsx, packages/sdk, apps/backend/src/public, apps/backend/src/routes/public, customer API-key settings, document submissions, or their package docs.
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
   API-key data changes.

## Non-negotiable rules

- `@reintersect/api` owns the exact private HTTP contract, strict request schemas,
  forward-compatible response schemas, semantic errors, middleware declarations, and generated
  client shape.
- `@reintersect/jsx` owns only the opaque authoring tree, JSX runtime, components, and renderer.
  It never imports the private API contract or exposes editor/storage terminology.
- `@reintersect/sdk` owns consumer inputs, transport mapping, Effect services/layers, document and
  asset orchestration, the Promise facade, and the app stream client (`createReintersectStream`,
  Effect `ReintersectStream.make`). Its packed output must not reveal `@reintersect/api`.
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
- App stream webhooks (`/hooks/{streamId}/{token}`, outside `/v0`) are the one exception: the
  body accepts `idempotency_key`, derived from `X-GitHub-Delivery` on the `/github` route. The
  SDK stream client forwards the caller's `idempotencyKey`, makes one attempt, never retries, and
  needs no API key because the URL is the credential. It rejects file, image, and mention nodes
  locally. The audit exempts `stream*` sources and stream-titled doc sections from the ban.
- Promise code belongs only at explicit customer or platform adapters. Cancellation and defects
  reject at the Promise facade; modeled failures use `{ data, error }`.
- Target 200 lines per production file. A file above 400 lines requires decomposition before more
  behavior is added, except `apps/backend/src/routes/` resource modules that co-locate one static
  HTTP handler group. Review those by whether handlers remain linear compositions of smaller domain
  operations; do not split each handler into its own file merely to satisfy the numeric gate.
- Do not add compatibility branches for unshipped behavior. Shipped compatibility requires
  evidence, an owner, a removal condition, and focused tests.

## Verification

Follow [testing.md](references/testing.md). For cross-cutting changes, require an independent,
adversarial review before handoff.
