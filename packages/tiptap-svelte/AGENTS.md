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

- This package may use `@reintersect/zero` and `@reintersect/zero-svelte` for editor-owned interactive UI. Those imports must never move into `@reintersect/tiptap`.
- Mention visuals and hover cards live in `src/svelte/nodes/mention/`. Separate person, circle, and post components each own their target Zero query, availability state, and navigation from the already-resolved target; post mentions also own reply preloading. Person identity stays on the warm `people.person` query. Viewer-relative detail queries may start on hover/focus intent, remain active while the card or drawer is open, and unsubscribe on close with a bounded Zero TTL retaining the materialization. Never start detail queries eagerly for every rendered mention, and keep cards as data-only renderers instead of starting queries inside them.
- The app must call `setMentionAdapter({ search, imageResolver, resolveLink? })` (see `src/svelte/nodes/mention/searchContext.ts`). `useMentionAdapter()` deliberately throws when that integration is missing. Search credentials, CDN image policy, accepted permalink origins, and paste-time URL lookup remain application-owned behavior. The optional `resolveLink` returns a complete mention node for a recognized URL; the package owns the pending paste transaction, graceful ordinary-link fallback, ongoing target queries, navigation, visuals, and cards.
- Editor-owned Svelte contexts are forwarded into node views and the suggestion popup via `Mention.configure({ contexts })` — the isomorphic `MentionOptions.contexts` map is passed to `renderSuggestion(contexts)` and into `SvelteRenderer`. Adapters set above the editor are captured by the preset's `getAllContexts()` snapshot.
- Custom emoji nodes read one application adapter set with `setCustomEmojiAdapter(...)` (see `src/svelte/nodes/customEmoji/adapter.ts`). The adapter's getters are reactive, so read them inside `$derived`. Renderers use `useOptionalCustomEmojiAdapter()` and fall back to a muted `:name:` span without an adapter or record; `useCustomEmojiAdapter()` throws beneath no provider. The `CustomEmoji` extension captures the adapter from preset contexts into `editor.storage.customEmoji.adapter` at init, which is how the memoised emoji suggestion and the shortcode input/paste rules reach it. Adder and circle detail queries start only on hover/focus intent, like mention cards.
- Do not route mutations that already flow through `uploadProvider` (upload/download) into Zero; keep those flows as-is.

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
- `anchorHighlights.ts` paints through the CSS Custom Highlight API only. It never adds spans,
  classes, or attributes to rendered content, and paints nothing where the API is missing.
- A node's static and interactive variants must yield the same walked text. The painter
  re-resolves after the gate flip remounts DOM, and a text difference between the two variants
  moves or drops highlights.

## Verification

- Run `pnpm --filter @reintersect/tiptap-svelte typecheck` (svelte-check) and
  `pnpm --filter @reintersect/tiptap-svelte test` after package changes.
- For dashboard editor runtime changes, reuse `pnpm stack start`; for static validation, run the
  relevant dashboard or Svelte package checks directly.
