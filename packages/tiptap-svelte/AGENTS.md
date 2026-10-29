# @reintersect/tiptap-svelte Agent Notes

This package owns the Svelte Tiptap editor: editor components, node views, static rendering, suggestion UI, and dashboard-facing editor surfaces. Platform-neutral schemas, validators, content helpers, and server conversion live in `@reintersect/tiptap`, which this package depends on — never the reverse.

## Layout

- `src/svelte/` is the package surface. The root export (`@reintersect/tiptap-svelte`) is `src/svelte/index.ts`.
- `src/lib/svelte/` holds the Svelte node/mark view renderers (`SvelteNodeViewRenderer`, `SvelteMarkViewRenderer`, `SvelteRenderer`) built on `createMarkBase`/`createNodeBase` from `@reintersect/tiptap/lib`.
- `src/stories/` holds the Storybook stories (`pnpm --filter @reintersect/tiptap-svelte storybook`). Their Vitest browser smoke tests are opt-in via `STORYBOOK_VITEST=1` and need Playwright's `chromium-headless-shell`; plain `test` skips them.
- Package-internal imports use `#svelte/...` and `#lib/svelte/...` (the `#*` → `./src/*` mapping); imports from the core package use `@reintersect/tiptap/isomorphic`, `/isomorphic/codeBlock`, or `/lib`.

## Copy

- Every user-visible string in this package (placeholders, slash-menu titles, bubble-menu labels,
  toasts, aria labels, card text) lives in `packages/copy/messages/en/editor.json`,
  `editor-references.json`, `editor-tables.json` or `mentions.json` and is rendered through `m.<key>()` from
  `@reintersect/copy/messages`. Load the `app-copy` skill before adding copy; `pnpm lint:copy`
  fails on hardcoded literals here.
- Messages are locale-static, so the static-render cache assumption (contexts never affect
  `renderHTML` output) still holds. A second locale would have to enter the cache key.

## Data Access

- Node views and marks never import `@reintersect/zero` or `@reintersect/zero-svelte` and never call a session-only route for the data they render. They read it through adapters set in Svelte context: `setMentionDataAdapter`, `setCustomEmojiDataAdapter` (beside the `setCustomEmojiAdapter` record store), `setCitationDataAdapter`, `setReferenceDataAdapter` (with `setReferenceHost` for block contexts), `setMediaAdapter`, and `setVideoAdapter`. The dashboard implements them over Zero and its API in `apps/dashboard/src/lib/components/editor/adapters/` and `apps/dashboard/src/lib/video/useVideoAdapter.ts`, installed once by `TipTapContextProvider.svelte`. Zero stays allowed only for editor-owned surfaces such as the `/granola` slash search, and those imports must never move into `@reintersect/tiptap`.
- Each node declares the data it renders as an interface in its own `types.ts` and types its adapter slot as `FromAdapter<NodeData, Args>` (`src/svelte/adapters/reactiveQuery.ts`). A read is a hook called once during component init with an args getter that returns `ReactiveQuery<T>`; never add a Promise-returning render read. Hosts build slots with `fromZeroQuery` or `fromTanstackQuery` and a `transformData` that returns exactly the node's type, with no casts or `any`. Pure URL builders (media URLs, reference `imageUrls` and `embedMedia`, video `posterSources`) may stay synchronous.
- Render every status distinctly: `loading`, `incomplete` (keep partial data visible), `complete`, `notFound` (only when the source is authoritative), and `error`. Keep `details` intact; do not collapse Zero's `incomplete` into loading or turn an HTTP error into `notFound` unless the adapter's `isNotFoundError` says so.
- Every adapter is optional. Read it through the `use*` getter that returns `undefined`, fall back to the static rendering without it, and never throw.
- Adapters are read-only. Writes keep their existing paths (editor transactions, host action contexts such as `setVideoMomentActions`, the dashboard's Zero mutators). Read-only hosts call `provideContentMutations(() => false)`; blocks read `useContentMutations().enabled`, which is true without a provider, and hide or disable write affordances while it is false. Play, zoom, and downloads stay.
- Downloads, Save image, and Copy link come from the media adapter's `downloads`, never from the upload provider. `UploadProviderContext` carries only `uploadMutationOptions` and `videoUpload` for placeholders, so a read-only host never needs one.
- Mention visuals and hover cards live in `src/svelte/nodes/mention/`. Separate person, circle, and post components each own their availability state and navigation from the already-resolved target. Detail reads (shared circles, memory facts, post prefetch) and custom emoji adder and circle reads wait for hover/focus intent: pass `undefined` args until the card or drawer opens. Never start detail reads eagerly for every rendered mention, and keep cards as data-only renderers instead of starting reads inside them.
- The app must also call `setMentionAdapter({ search, resolveLink? })` (see `src/svelte/nodes/mention/searchContext.ts`) for the suggestion popup, whose `useMentionAdapter()` deliberately throws when that integration is missing. Search credentials, CDN image policy, accepted permalink origins, and paste-time URL lookup remain application-owned behavior. The optional `resolveLink` returns a complete mention node for a recognized URL; the package owns the pending paste transaction, graceful ordinary-link fallback, navigation, visuals, and cards.
- Editor-owned Svelte contexts are forwarded into node views and the suggestion popup via `Mention.configure({ contexts })`: the isomorphic `MentionOptions.contexts` map is passed to `renderSuggestion(contexts)` and into `SvelteRenderer`. Adapters set above the editor are captured by the preset's `getAllContexts()` snapshot.
- Custom emoji nodes render from one record store set with `setCustomEmojiAdapter(...)` (see `src/svelte/nodes/customEmoji/adapter.ts`). Its getters are reactive, so read them inside `$derived`. Renderers use `useOptionalCustomEmojiAdapter()` and fall back to a muted `:name:` span without an adapter or record; `useCustomEmojiAdapter()` throws beneath no provider. The `CustomEmoji` extension captures the store from preset contexts into `editor.storage.customEmoji.adapter` at init, which is how the memoised emoji suggestion and the shortcode input/paste rules reach it.

## Static Rendering and Interactivity

- `<Tiptap class>` styles a wrapper, not the editable element: ProseMirror builds its own
  `contenteditable` div inside the mount node and sizes it by content. Padding and `min-height`
  on the wrapper become dead space that swallows clicks instead of placing the caret. Box metrics
  belong on `config.editorClass`, which is applied to the editable element itself.
- Editors are created with `injectCSS: false`; every editor and static-renderer style rule lives
  in `src/svelte/staticRenderer/tiptap.css`. Never rely on Tiptap's injected styles — a rule that
  only exists via injection will be missing from static renders.
- `MaybeStaticContent` picks its renderer family by **content shape**, not row interactivity:
  `hasInteractiveNode(content)` (mention / externalReference / customEmoji / image / codeBlock / file / provenance) selects the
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
  New node views must respect the gate and must not change their box when it flips. Static
  reference and quote nodes may subscribe to their read-only Zero metadata queries so the
  source is ready before interaction; keep timers, mutation triggers, and event listeners gated.
- Embeds and any other iframe follow the same rule. The static variant (`StaticReferenceBlock`
  renders `EmbedBlock` with `interactive={false}`) mounts no iframe, no `IntersectionObserver`,
  no timer, and no `message` listener, and shows a same-size placeholder instead: the poster
  without its play button, or the skeleton at the player's height. Only the interactive variant
  loads the provider frame.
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
- Both read-only renderers override `paragraph` through `staticRenderer/jumboParagraph.ts` to add
  `emoji-jumbo` to emoji-only paragraphs; a non-jumbo paragraph must stay byte-identical to the
  stock `["p", {}, 0]` output. The output depends only on content, so the HTML cache keying is
  unchanged. The live editor keeps the stock paragraph.

### Text anchors

- `staticRenderer/anchorTextWalker.ts` must produce exactly `projectAnchorText` from
  `@reintersect/tiptap/isomorphic` for the same document. Anchors are created in the browser and
  validated and remapped on the server against the JSON projection, so any drift misplaces
  highlights or rejects reactions.
- Block elements (`p`, headings, `blockquote`, `pre`, `li`) end with `\n`; mention, external
  reference, emoji, and `br` elements are single tokens read from their `data-*` attributes;
  `button`, `[aria-hidden="true"]`, `[data-rei-copy-ignore]`, `[data-anchor-skip]`, `.sr-only`,
  `[hidden]`, and `[data-quote]` subtrees are skipped. Mark UI chrome with `data-anchor-skip` or
  one of the other skip selectors; a new inline atom needs a token rule here and a matching rule
  in `projectAnchorText`.
- `anchorHighlights.ts` paints static and read-only content through the CSS Custom Highlight API
  only. It never adds spans, classes, or attributes to rendered content, and paints nothing where
  the API is missing.
- The live story editor paints passage reactions with ProseMirror inline decorations instead. The
  `PassageAnchors` extension (installed by `getStoryPreset`) wraps each visible segment of a
  resolved passage in `span.rei-passage-anchor[data-anchor-key]` and adds
  `rei-passage-anchor-active` and `rei-passage-anchor-flash` for the open and flashed passage. Their
  rules sit in `tiptap.css` beside the `::highlight(rei-text-anchor*)` rules and must keep the same
  colours, so the static first paint and the live editor match. Decorations never write to the
  document, so they never produce Yjs updates.
- `textReactions/editorAnchorController.ts` drives that extension through plugin meta and never
  calls `registerPlugin`: any plugin reconfigure makes y-sync rebuild the whole document. It keeps
  its entries across mount and unmount, reads rects from the decoration elements, and still paints
  the selection preview through the Highlight API. Passage text and offsets come from
  `storyPassageText` in `@reintersect/tiptap/isomorphic`, where hidden inline anchors add no text
  and end a gate run.
- A node's static and interactive variants must yield the same walked text. The painter
  re-resolves after the gate flip remounts DOM, and a text difference between the two variants
  moves or drops highlights.

## Verification

- Run `pnpm --filter @reintersect/tiptap-svelte typecheck` (svelte-check) and
  `pnpm --filter @reintersect/tiptap-svelte test` after package changes.
- For dashboard editor runtime changes, reuse `pnpm stack start`; for static validation, run the
  relevant dashboard or Svelte package checks directly.
