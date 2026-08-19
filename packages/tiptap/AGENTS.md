# @reintersect/tiptap Agent Notes

This package owns Tiptap-specific code. Keep package boundaries explicit so backend, dashboard, background jobs, and future Zero client mutators can share the right pieces without pulling browser/UI code into server bundles.

## Public Entry Points

- `@reintersect/tiptap/isomorphic` is for pure shared types, schemas, validators, content helpers, and extension metadata that can run anywhere.
- `@reintersect/tiptap/server` is for Node/Bun/server-only rendering, conversion, and helpers.
- `@reintersect/tiptap/svelte` is for Svelte editor components, Svelte node views, and dashboard-facing editor UI.
- `@reintersect/tiptap/utils` is for general Tiptap utilities that may currently bridge legacy code. Prefer narrower `isomorphic` or `server` imports when adding new consumers.
- `@reintersect/tiptap/errors` is for shared Tiptap error classes.
- `@reintersect/tiptap/react-native` is for Expo/React Native editor code only.

## Dependency Boundaries

- `isomorphic` must not import Svelte, browser-only modules, `@reintersect/ui`, or server-only APIs.
- `server` may import server rendering/conversion libraries, but must not import Svelte components.
- `svelte` may depend on `@reintersect/ui`, `@reintersect/zero`, and `@reintersect/zero-svelte` for editor-owned interactive surfaces. Keep those imports inside the Svelte entrypoint.
- `@reintersect/effect` must not depend on `@reintersect/tiptap`. Shared validation belongs here, not in `@reintersect/effect`.
- Avoid introducing `@reintersect/ui -> @reintersect/tiptap -> @reintersect/ui` cycles. If UI needs Tiptap behavior, prefer UI re-exporting from this package after ownership has moved.

## Where To Put New Code

- Pure JSON/content helpers: `src/isomorphic/contentHelpers.ts` or another `src/isomorphic/*` module.
- Effect Schema validators for Tiptap content: `src/isomorphic/validators.ts`.
- Content type names and metadata: `src/isomorphic/contentTypes.ts`.
- Server-only markdown/HTML conversion: `src/server/*` unless it still needs legacy utilities in `src/utils/*`.
- Svelte editor components and node views: `src/svelte/*` or `src/lib/svelte/*`.
- Temporary compatibility re-exports: keep them obvious, usually in `src/svelte/legacy.ts`, and remove them as callers migrate.

## Data Access

- The Svelte entrypoint may use `@reintersect/zero` and `@reintersect/zero-svelte` for editor-owned interactive UI. Do not leak those imports into `isomorphic`, `server`, or React Native entrypoints.
- Mention visuals and hover cards live in `src/svelte/nodes/mention/`. Separate person, circle, and post components each own their one live Zero query, availability state, and navigation from the already-resolved target; post mentions also own reply preloading. Keep cards as data-only renderers instead of starting parallel queries inside them.
- The app must call `setMentionAdapter({ search, imageResolver })` (see `src/svelte/nodes/mention/searchContext.ts`). `useMentionAdapter()` deliberately throws when that integration is missing. Search credentials and CDN image policy remain application-owned behavior; target resolution, navigation, visuals, and cards live with the mention blocks in this package.
- Editor-owned Svelte contexts are forwarded into node views and the suggestion popup via `Mention.configure({ contexts })` — the isomorphic `MentionOptions.contexts` map is passed to `renderSuggestion(contexts)` and into `SvelteRenderer`. Adapters set above the editor are captured by the preset's `getAllContexts()` snapshot.
- Do not route mutations that already flow through `uploadProvider` (upload/download) into Zero; keep those flows as-is.

## Migration Constraints

- The current migration is intentionally incremental. Do not move all UI components at once unless the imports and package graph are verified.
- Prefer replacing remaining helper-only imports from `@reintersect/ui/extensions` with this package first.
- Keep backend and background jobs importing from `@reintersect/tiptap/isomorphic` or `@reintersect/tiptap/server`, not `@reintersect/tiptap/svelte`.
- Keep dashboard editor UI importing from `@reintersect/tiptap/svelte`.
- Do not add backwards-compatibility layers unless a current consumer needs them.

## Static Rendering and Interactivity

- Editors are created with `injectCSS: false`; every editor and static-renderer style rule lives
  in `src/svelte/staticRenderer/tiptap.css`. Never rely on Tiptap's injected styles — a rule that
  only exists via injection will be missing from static renders.
- `MaybeStaticContent` picks its renderer family by **content shape**, not row interactivity:
  `hasInteractiveNode(content)` (mention / image / codeBlock / file / provenance) selects the
  `InteractiveContent` component tree, everything else renders as cached static HTML. The
  choice is stable for a given document and never flips at runtime.
- Row interactivity is the second axis: `setRichContentInteractive(() => ready)` /
  `richContentInteractive.ts` — virtualized rows pass their `useRowInteractive(...).ready`
  signal — gates the **per-node** Static ↔ Interactive component choice inside the
  `InteractiveContent` tree (plus the read-only mention-selection attachment). The gate defaults
  to interactive when no provider exists, so editors and non-virtualized surfaces stay live.
- The per-node gate flip **remounts DOM**, so a node's static and interactive variants must be
  pixel-identical at rest: same element structure, classes, and box. Established patterns:
  `PersonMention` renders the static placeholder-circle structure around `FacehashAvatar` and
  only fades the avatar in on top of it; both image variants share the
  `nodes/image/loadedImageSrcs.ts` cache so a known-loaded src never re-enters a loading state
  on swap; `CodeBlockShell` reads its persisted `wrapped` state at init (never flipping it in
  `onMount`); natural-size measurements (image/embed dimensions) are hoisted to the node wrapper.
  New node views must respect the gate — no live queries, timers, or event listeners while
  static — and must not change their box when it flips.
- When adding a node type, add both the static component and the interactive node view, and keep
  their DOM parity verified in the visual comparison flows before shipping.
- Static rendering is cached in `src/svelte/staticRenderer/staticRenderCache.ts`: preset
  extensions and their ProseMirror schema are memoized per `(type, config)` (contexts never
  affect `renderHTML` output — they only configure node views and suggestions, which static
  rendering never invokes), and rendered HTML is kept in a bounded LRU keyed
  `type|memoKey|configKey`. Rendering stays synchronous `{@html}` — deferred/cloned DOM
  insertion was benched and rejected because rows inserting empty break bottom-anchored
  scroll geometry, and a recursive `svelte:element` renderer measured ~16× slower than
  `{@html}` per instance. If a change makes `renderHTML` output depend on contexts, the
  cache keying must change with it.

## Build Notes

- `tsdown.config.ts` intentionally builds TS entrypoints separately and disables code splitting for package entrypoints. This prevents stale shared chunk references in `dist` from breaking runtime imports during Turbo/codegen workflows.
- `pnpm run build` cleans `dist`, builds TS outputs, packages Svelte outputs into `dist/svelte` and `dist/lib/svelte`, then removes generated type files from `src`.
- `pnpm run codegen` is the Turbo dev preflight: it rebuilds outputs in place without cleaning `dist`, so running apps never observe missing package exports during `turbo watch`.
- If you add or rename public entrypoints, update `package.json` `exports` and `tsdown.config.ts` together.

## Verification

- Run `pnpm --filter @reintersect/tiptap build` after package changes.
- For backend/shared validation changes, run `pnpm --filter @reintersect/backend typecheck`.
- For Effect boundary changes, run `pnpm --filter @reintersect/effect typecheck`.
- For dashboard editor runtime changes, reuse `pnpm stack start`; for static validation, run the
  relevant dashboard or Svelte package checks directly.
