# @reintersect/tiptap Agent Notes

This package owns platform-neutral Tiptap code: shared schemas, validators, content helpers, server conversion, and the React Native editor. The Svelte editor lives in `@reintersect/tiptap-svelte`; keep package boundaries explicit so backend, dashboard, background jobs, and Zero client mutators can share the right pieces without pulling browser/UI code into server bundles.

## Public Entry Points

- `@reintersect/tiptap/isomorphic` is for pure shared types, schemas, validators, content helpers, and extension metadata that can run anywhere.
- The isomorphic barrel also carries the story passage helpers from `src/isomorphic/story/passage.ts`: `storyPassageText`, `storyPassageOffset`, `storyPassageSegments`, `storyBlockId`, `storyBlocksById`, `passageGateRun` and `passageGateRunAround`. They take ProseMirror nodes and work in `projectAnchorText` offsets, so the Svelte editor and the backend resolve passages and gate runs the same way. A range is in one gate run when no gate mark change and no hidden anchor falls strictly inside it. They stay off `isomorphic/story/attrs`, which must not reach ProseMirror or the anchor projection at runtime.
- `@reintersect/tiptap/isomorphic/blockUi/portable` is the block-UI validator and text projection with no editor code. The SDK bundles it, so nothing it reaches may import `@tiptap/*`, ProseMirror, Svelte or the DOM, even as a type. Content expressions live in `blockUi/contentModel.ts`, which both the node factories and its pure matcher read.
- `@reintersect/tiptap/isomorphic/story/attrs` is the story document's node and mark names, block id types and attrs schemas. The lens, backend and Metro import it, so nothing it reaches at runtime may import anything beyond `effect` and `@reintersect/effect/schema` (type-only imports are fine). y-tiptap deletes nodes a schema can't parse, so story schema changes stay additive and ship to the server first.
- `@reintersect/tiptap/isomorphic/codeBlock` is the shared lowlight instance and code-block language metadata used by the Svelte code-block UI and server-side parity tests.
- `@reintersect/tiptap/server` is for Node/Bun/server-only rendering, conversion, and helpers.
- `@reintersect/tiptap/lib` is the platform-neutral `createMarkBase`/`createNodeBase` factories that each platform's node-view adapters build on.
- `@reintersect/tiptap/utils` is for general Tiptap utilities that may currently bridge legacy code. Prefer narrower `isomorphic` or `server` imports when adding new consumers.
- `@reintersect/tiptap/errors` is for shared Tiptap error classes.
- `@reintersect/tiptap/react-native` is for Expo/React Native editor code only.

## Dependency Boundaries

- No entrypoint in this package may import Svelte, `@reintersect/ui`, `@reintersect/zero`, or `@reintersect/zero-svelte`. Editor UI belongs in `@reintersect/tiptap-svelte`, which depends on this package — never the reverse.
- `isomorphic` must not import browser-only modules or server-only APIs.
- `server` may import server rendering/conversion libraries.
- `@reintersect/effect` must not depend on `@reintersect/tiptap`. Shared validation belongs here, not in `@reintersect/effect`.

## Where To Put New Code

- Pure JSON/content helpers: `src/isomorphic/contentHelpers.ts` or another `src/isomorphic/*` module.
- Effect Schema validators for Tiptap content: `src/isomorphic/validators.ts`.
- Content type names and metadata: `src/isomorphic/contentTypes.ts`.
- Server-only markdown/HTML conversion: `src/server/*` unless it still needs legacy utilities in `src/utils/*`.
- Svelte editor components and node views: `packages/tiptap-svelte`, not here.

## Build Notes

- `tsdown.config.ts` intentionally builds TS entrypoints separately and disables code splitting for package entrypoints. This prevents stale shared chunk references in `dist` from breaking runtime imports during Turbo/codegen workflows.
- `pnpm run build` cleans `dist`, builds TS outputs, then removes generated type files from `src`.
- If you add or rename public entrypoints, update `package.json` `exports` and `tsdown.config.ts` together.

## Verification

- Run `pnpm --filter @reintersect/tiptap build` after package changes.
- For backend/shared validation changes, run `pnpm --filter @reintersect/backend typecheck`.
- For Effect boundary changes, run `pnpm --filter @reintersect/effect typecheck`.
- Editor-facing changes usually also need `pnpm --filter @reintersect/tiptap-svelte typecheck` because the Svelte package consumes `isomorphic` and `lib`.
