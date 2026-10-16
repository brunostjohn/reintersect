# Change playbooks

## Add or change an endpoint

1. Change the strict request schema, forward-compatible response DTO, and semantic error leaves in
   `packages/api`.
2. Compose the endpoint into the existing contract group.
3. Implement the matching backend domain operation.
4. Wire it in the single resource handler file.
5. Add the Effect SDK operation, then the Promise facade mapping.
6. Update the package documentation and generated-client typing tests.

Never define an endpoint only in the backend or hand-maintain a second wire schema.

## Change documents or JSX

Preserve this flow:

`authoring element -> semantic submission -> server enrichment -> resolved response`

- Submission mentions contain reference identity only; the backend supplies trusted labels.
- Source assets are uploaded before submission and replaced with semantic asset IDs.
- Resolved documents passed back into writes are normalized to submission form and trusted metadata
  is stripped.
- Storage conversion and canonical storage validation stay backend-only.
- Keep generated catalogs byte-identical and keep customer packages editor-agnostic.

## Change SDK transport or policy

- Keep the Effect operation as the source of truth.
- Map platform transport/decode failures into semantic SDK errors without catching defects.
- Preserve known API errors. Sanitize unrecognized non-success responses as
  `ReintersectApiUnknownError` without retaining their body, tag, or cause.
- Add Promise conversion only through the managed runtime facade.
- Apply bounded jittered retries only to reads. Do not accept or generate mutation idempotency keys
  for the authenticated API; only the app stream client forwards a caller-supplied key.
- Preserve fiber interruption and convert caller `AbortSignal` cancellation to `AbortError`.

## Change an app piece, component or delivery type

1. Change the wire schema in `packages/api/src/apps` first (delivery data, result, manifest entry,
   error leaf), keeping requests strict and results forward-compatible.
2. Update the Promise piece in `packages/sdk/src/app` and its Effect twin in `src/effect`; both must
   produce the same manifest and wire output.
3. For a new component, add the `ui*` node and attrs in `packages/tiptap/src/isomorphic/blockUi`,
   regenerate the SDK mirrors (`node packages/tiptap/scripts/generateBlockUiIcons.mjs`), then add
   the component in `src/components` with typed props.
4. Extend the testing kit so the new behaviour is observable (`src/testing`), and add a type test
   (`*.typecheck.tsx`) for every new type-level guarantee.
5. Update `docs-public/` (the guide, the component or protocol reference, and `docs-public/api-reference`
   for endpoints) and `docs/packages/sdk.mdx`. Run `node docs-public/scripts/check-sdk-imports.mjs`.
6. If the backend must change too, follow `reintersect-apps`.

## Change API-key settings

- Creation derives user, member, workspace, access policy, prefix, and expiry policy server-side.
- Accept only lowercase `read` and `readWrite`; write routes require exact `readWrite`.
- Keys are immutable and revoke-only after creation.
- Query the existing Better Auth `apikey` table through Zero; do not add a duplicate projection.
- Strictly decode member/access metadata and explicitly copy display-safe fields before rendering.
- Never render, log, or forward the stored key/hash, permissions, or rate-limit internals.
- Let Zero synchronization update the UI.

## Publish the SDK

- Keep named ESM exports, strict TypeScript, `sideEffects: false`, explicit export maps, declarations,
  and no JavaScript or declaration source maps.
- Bundle the private contract and remove its paths and source contents from packed artifacts.
- Keep Effect dependencies external peers and verify the packed manifest contains no private package
  reference.
- Reject `.map` files and `sourceMappingURL` directives from the final production artifact.
