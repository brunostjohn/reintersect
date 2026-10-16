# Architecture and ownership

## Contract package

`packages/api` is private but is the single source of truth for the customer HTTP contract. It
exports the Effect `HttpApi`, strict request schemas, forward-compatible response DTOs, inferred
wire types, semantic error classes and unions, and the narrow server middleware/principal contract.
Endpoint changes start here. Response DTOs drop additive unknown object properties recursively but
still reject malformed known fields and unknown closed literals.

Keep contract fields semantic and JSON-safe. Do not expose database models, stored document shapes,
ORM vocabulary, arbitrary causes, bytes, validators, or editor-specific names. Use branded boundary
identifiers internally while keeping SDK call inputs ergonomic.

## Authoring package

`packages/jsx` is the private source package for document authoring. It produces an opaque authoring
element and renders it to an in-memory semantic document. Binary sources may exist in that in-memory
value; they never cross HTTP directly. Custom definitions remain a standalone authoring feature and
are rejected by SDK operations that cannot persist them.

Catalogs for closed languages, emoji names, and MIME types come from one deterministic generator.
The API and JSX generated modules must remain byte-identical.

## SDK package

`packages/sdk` bundles the private contract and authoring implementation into JavaScript and
declarations. The async and Effect entrypoint families share one JSX runtime and one opaque element
brand (`Symbol.for("@reintersect/jsx/element")`), so elements and components cross freely between
them. Function components render lazily and may return JSX or a Promise of JSX; only the Effect
entrypoint renders components that return an Effect. Effect and Effect Platform remain peers of the
Effect family, while the async family ships without runtime peer imports.

The Effect service is canonical. The Promise client owns one `ManagedRuntime`, returns modeled
failures as a discriminated result, rejects cancellation as `AbortError`, rejects defects, and
exposes `close()` plus `Symbol.asyncDispose`.

Reads may use bounded jittered retries for modeled retryable failures. Mutating calls and uploads
make one transport attempt in the MVP. Effect callers can explicitly compose their own retry if they
understand the duplicate-write risk.

The app stream client (`streams.ts`, `streamPayload.ts`, `streamClient.ts`) posts to a webhook URL
that carries its own credential, so it takes no API key and does not use the generated `HttpApi`
client. It renders JSX through the reply document path with an upload that always fails, rejects
file, image, and mention nodes, encodes `ReintersectStreamEventPayloadSchema`, and makes one
attempt. It forwards the caller's idempotency key, which only the webhook contract accepts, and
reports network failures with the URL origin only.

## App builder surface

The SDK's app half (0.4.0) is mapped in `docs/packages/sdk.mdx` (App platform); the platform it talks
to is the `reintersect-apps` skill. Ownership that matters when changing it:

- `@reintersect/api/apps` is the wire contract for deliveries, results, the manifest, `/v0` app
  endpoints and their errors. The SDK decodes deliveries and encodes results with these schemas;
  never hand-write a second shape in `packages/sdk`.
- `src/app/` composes pieces immutably (`createReintersectApp().addBlock()...`). Readiness is a type
  (`appChecks.ts`): `app.fetch` only exists when blocks, env, config, route scopes and Effect services
  line up, and the same checks run at runtime. Promise and Effect pieces never mix
  (`AppFamilyMismatch`).
- `src/components/` compiles JSX to `ui*` block-UI nodes through `catalogElement`; names, icons and
  limits are generated mirrors of `packages/tiptap/src/isomorphic/blockUi`. Structure rules live on
  the host (`rules.ts`) and run in `reintersect check` through `POST /v0/apps/check/trees`; the SDK
  ships no editor schema.
- `src/client/` is the app client for both families: scope-gated methods, interaction token for the
  delivery's own block, read-only retries, `renderPayload`.
- `src/testing/` drives signed deliveries through the real router against a fake API; recipes in
  `src/recipes/__examples__` feed `docs-public/recipes`.
- `src/cli/` is the `reintersect` bin (`@effect/cli` + Ink); `esbuild` and `miniflare` are optional
  peers loaded on demand.
- Build lanes (`tsdown.config.ts`): `async` inlines Effect, `effect` keeps it external under
  `dist/effect`, `cli` is a Node bin. `verifyPackedLanes.mjs` installs the packed tarball to prove
  each lane resolves.

## Backend and settings

`apps/backend/src/public` owns reusable domain operations. `apps/backend/src/routes/public` owns one
static `HttpApiBuilder.group` per resource file and co-locates that resource's HTTP handlers. Route
files may be longer than the general production-file target. Keep each handler as readable, linear
orchestration over smaller domain operations; a long local Prisma query is acceptable when extracting
it would obscure the query, but reusable validation, enrichment, transformation, and side-effect
logic belongs in the domain modules.

Authentication provides only the narrow principal. Queries are scoped by workspace and active
membership; inaccessible resources use the same resource-specific not-found error as missing ones.
Trusted mention and asset metadata is overwritten on the server before canonical validation.

Better Auth owns API-key creation, verification, and revocation. Metadata is exactly
`{ access, memberId }`, with caller-provided member scope overwritten from the authenticated active
paid workspace. Dashboard listing queries the existing `apikey` table through Zero, scopes rows by
the authenticated user, and strictly decodes metadata to filter the active member. The dashboard
derives an explicit display model instead of forwarding raw synchronized rows; it needs no manual
refetch or cache invalidation.
