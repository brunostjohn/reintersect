# Testing and release checks

Run the smallest relevant checks first, then widen in proportion to the boundary changed.

## Contract and packages

```sh
pnpm --filter @reintersect/api test
pnpm --filter @reintersect/api typecheck
pnpm --filter @reintersect/jsx test
pnpm --filter @reintersect/jsx typecheck
pnpm --filter @reintersect/sdk test
pnpm --filter @reintersect/sdk typecheck
pnpm --filter @reintersect/api build
pnpm --filter @reintersect/sdk build
pnpm --filter @reintersect/sdk publint
```

Verify strict request excess-property rejection, recursive removal of additive response properties,
direct error union membership, Effect/Promise result equivalence, Date decoding, cancellation,
defect rejection, asset adapters, document conversion, and absence of private contract references
in packed SDK artifacts.

## Backend and settings

Run focused backend tests for the touched handler/domain module, authentication/access concealment,
document enrichment, asset ownership, pagination anchors, side effects, and safe 500 mapping. For
API-key settings, cover exact lowercase access, server-derived member scope, direct `apikey` Zero
synchronization, strict metadata-to-display derivation, create/reveal/revoke behavior, and read
versus write middleware.

Run Zero and Zero-Svelte tests/typechecks when their definitions or consumers change. Use the Svelte
skills and autofixer for `.svelte` work.

## Policy checks

```sh
node .agents/skills/reintersect-api-sdk/scripts/audit.mjs
pnpm lint:check
pnpm format:check
git diff --check
```

The audit fails on: files above 250 lines in the audited roots (warning above 200; single-group
route files exempt), editor terms in customer packages, their docs or the SDK's packed output, the SDK
importing the editor package outside its allowed files, idempotency or replay machinery outside the
stream exemptions, `Schema.Any`/`Schema.Unknown` or non-`TaggedError` errors in the public contract,
client-supplied principal scope, Promise code outside `PROMISE_BOUNDARIES`, relative imports beyond
`./segment`, extra route groups, encoded cursors, unbounded or write-path retries, package manifest
and bundling drift, API-key reads outside Zero, catalog or block mirror drift, and source maps or
private contract paths in `packages/sdk/dist`. Route modules are reviewed for one-group
organization and composed handler readability instead of raw length.

For a cross-cutting change, ask an independent agent to review the final diff for Promise leakage,
manual retry loops, mutable orchestration, broad error mapping, wrong package ownership, accidental
compatibility, and missing negative tests.

## Developer docs

When `docs-public/` changes, run `mint validate` and `mint broken-links` in `docs-public/`, and
`node docs-public/scripts/check-sdk-imports.mjs` from the repository root (every `@reintersect/sdk*`
import in code fences must be a real export). Escape bare `<placeholder>` text in prose as `\<placeholder>`.
