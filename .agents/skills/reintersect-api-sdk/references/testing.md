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

The audit must reject forbidden customer terminology, private SDK leakage, contract looseness,
public idempotency remnants, automatic mutation retries, route-group sprawl, and new non-route
production files above the size gate. Route modules are reviewed for one-group organization and
composed handler readability instead of raw length.

For a cross-cutting change, ask an independent agent to review the final diff for Promise leakage,
manual retry loops, mutable orchestration, broad error mapping, wrong package ownership, accidental
compatibility, and missing negative tests.
