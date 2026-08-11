---
name: zero-frontend
description: Reintersect Svelte Zero conventions. Use when reading synchronized data, invoking Zero mutations, building reactive query state, or using the virtualized list components with packages/zero-svelte and packages/zero-virtual-svelte.
---

# Zero in Svelte

`@reintersect/zero-svelte` owns the Svelte client, provider, reactive query wrapper, and mutation wrapper. `@reintersect/zero-virtual-svelte` owns the virtualized list stores and components. The dashboard barrel at `$lib/components/zero` reexports both.

Do not exclude Zero reflexively. Dashboard reads and authenticated page mutations should use the
contextual Zero client whenever its identity and mutation contract fit. Choose another boundary
only for a concrete runtime or authorization constraint, such as a service worker that cannot own
Reintersect's member/workspace context.

## Imports and context

```ts
import { mutators, queries } from "@reintersect/zero";
import { useZero, useZeroQuery } from "$lib/components/zero";
```

`ZeroProvider` constructs the `Z` wrapper with a context containing `memberId`, `orgId`, and `userId`. Query definitions receive that context on the server. Browser calls pass only resource arguments:

```ts
const circle = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
```

Never pass session identity as query arguments. Returning `undefined` from the getter disables a conditional query:

```ts
const conversation = useZeroQuery(() =>
  conversationId ? queries.posts.thisPost({ postId: conversationId }) : undefined,
);
```

Use the callback's `ctx` only when choosing a query locally genuinely depends on client context; it is not an argument forwarding mechanism.

Context-owned utilities acquire `useZero()` themselves instead of requiring callers to pass a
`Z`. If the same utility intentionally runs both inside and outside `ZeroProvider`, check
`hasContext(ZERO_CONTEXT_KEY)` before acquisition and skip Zero-specific cleanup outside the
provider. Never construct a second Zero instance as a fallback.

## Reactive query state

`useZeroQuery` returns a reactive `Query` with:

| Member | Meaning |
| --- | --- |
| `current` | Current singular row, array, or `undefined` |
| `details` | Raw Zero result details |
| `complete` | Server-confirmed result is complete |
| `incomplete` | Result is still unknown and may already have local rows |
| `loading` | Incomplete with no data |
| `incompleteWithData` | Incomplete with cached or optimistic data |
| `notFound` | Complete singular absence or empty collection |
| `error` | Query error details when the result type is `error` |
| `refetch()` | Explicitly rematerialize the query |

Render from these states instead of maintaining a duplicate request cache. Mutations flow into active Zero views automatically; do not refetch after every write.

```svelte
{#if circle.loading}
  <CircleSkeleton />
{:else if circle.error}
  <ErrorState error={circle.error} onRetry={() => circle.refetch()} />
{:else if circle.notFound}
  <NotFound />
{:else if circle.current}
  <CircleView circle={circle.current} refreshing={circle.incompleteWithData} />
{/if}
```

## Mutations

Use `useZero()` and registered `mutators`. The returned client and server promises resolve to a discriminated result; they may also reject at the adapter boundary.

```ts
const z = useZero();

const { client, server } = z.mutate(mutators.comment.edit({ id: commentId, content }));
const optimistic = await client.catch((error) => ({ type: "error" as const, error }));

if (optimistic.type === "error") {
  showError(optimistic.error);
  return;
}

const authoritative = await server.catch((error) => ({ type: "error" as const, error }));
if (authoritative.type === "error") showError(authoritative.error);
```

- Await `client` when local optimistic acceptance gates the next UI action.
- Await `server` when navigation, destructive confirmation, or success messaging requires authoritative acceptance.
- Always inspect `result.type`; a settled result is not necessarily successful.
- Preserve editable input until the relevant result succeeds.
- Do not build retry loops or cache invalidation around mutations.
- `useZeroMutation` is available when TanStack mutation state callbacks are useful; direct `z.mutate(...)` remains the normal lightweight path.

## Waking a hidden client

`z.wakeUp(options?)` forwards to the pinned Zero visibility-watcher wake mechanism.
`z.connection.connect()` is not an equivalent replacement: the hidden connection loop remains
gated by `DocumentVisibilityWatcher`.

- `z.wakeUp()` treats a runnable hidden page as active and restarts the normal hidden disconnect
  timer. Repeated calls reset that timer. The current pinned Zero interval is five minutes; verify
  the installed source instead of treating that duration as a public API.
- `z.wakeUp({ keepAlive: true })` keeps the current hidden period active until the next real
  visibility cycle.
- A visible-to-hidden transition restores normal sleeping, and stale timers must not hide an
  actually visible page.
- It is safe for closed clients and runtimes without `document`.
- A service worker cannot execute page Zero. It posts `{ type: "wakeUpZero" }`; a listener beneath
  `ZeroProvider` calls the contextual `z.wakeUp()`.
- Page-created browser-notification delivery also calls `z.wakeUp()`.
- Worker messaging cannot force a frozen/discarded page to execute or make a hidden page visible.

This API patches pinned Zero internals. Inspect the installed Zero source and retain focused
visibility-watcher tests on every Zero upgrade. Read the `web-push` skill before changing the
service-worker message bridge or notification-delivery wake behavior.

## Virtualized lists

`ZeroVirtualizer` (element scroll) and `ZeroWindowVirtualizer` (window scroll) live in
`@reintersect/zero-virtual-svelte` and are re-exported from `$lib/components/zero`. Read
`docs/packages/zero-virtual-svelte.mdx` before changing the package itself.

The query props take the virtualizer core's object signature and return `{ query, options? }`:

```svelte
<ZeroVirtualizer
  getScrollElement={mainContentScrollElement}
  historyKey="circle-feed"
  listContextParams={{ circleSlug: data.slug }}
  getSingleQuery={({ id }) => ({
    query: queries.events.circleEventById({ circleSlug: data.slug, id }),
  })}
  getPageQuery={({ limit, start, dir }) => ({
    query: queries.events.circleFeed({ circleSlug: data.slug, limit, start, dir }),
  })}
  toStartRow={(row) => row}
  getRowKey={({ id }) => id}
  count={circleQuery.current?.eventCount}
  itemSize={240}
>
  {#snippet children(item)}
    <MessageBoardPostPreview post={item} teamSlug={data.slug} />
  {/snippet}

  {#snippet skeleton()}
    <PostPreviewSkeleton />
  {/snippet}

  {#snippet empty()}
    <MessageBoardEmptyState />
  {/snippet}

  {#snippet error(error)}
    <ErrorState {error} />
  {/snippet}
</ZeroVirtualizer>
```

Required behavior:

- `getPageQuery({ limit, start, dir, settled })` returns `{ query, options? }`. `options` is
  forwarded to `useZeroQuery` unchanged; the binding adds nothing of its own.
- `getSingleQuery({ id, settled })` supports permalink and anchor resolution.
- `getCursorPageQuery` (same signature as `getPageQuery`) opts into the cursor tier: a light
  structure query that keeps window shape while heavy detail rows stream in.
- `toStartRow(row)` supplies the cursor shape accepted by the page query.
- `getRowKey(row)` returns a stable unique ID.
- `listContextParams` is **required** and identity-compared. Pass the values the query closure
  captures; the component stabilizes the reference, but the content must change whenever those
  captured arguments do, or the list will not reset on a filter or sort change.
- `listDir` is the sort order of the visible list, not a page direction. Default `"backward"`
  (newest first); use `"forward"` for chronological threads.
- `historyKey` opts into Navigation-API scroll restoration and must be unique per list — two
  virtualizers sharing a key overwrite each other's saved position.
- Reach the store with `bind:virtualizer={v}` bound to `$state.raw`, then read `v.items`,
  `v.complete`, `v.loadedRows`, `v.total`, `v.error`.
- Use keyed snippets/blocks for nested collections and supply loading, empty, and error states.
- Paging triggers at ~70% through the loaded window in both directions (`nearEdgeFraction`,
  default 0.3) and the core pre-computes a warm anchor one zone ahead so the next window's
  queries materialize before the flip. Do not add manual scroll-position paging on top.

### The prefetch-shape law

The virtualizer's first page query is always `limit = minPageSize + 1` (the has-more probe),
`start: null`, and the boot direction. A named query's identity is
`h64(name + ":" + JSON.stringify(args))` — raw `JSON.stringify`, no key canonicalization —
so **caller key order is part of the hash** (and `undefined`-valued keys are dropped). A
prefetch with the same values in a different key order, a different limit, or a missing
`start: null` warms a parallel query and the surface still loads cold. Every surface
therefore builds its page queries through the shared canonical builders in
`packages/zero/src/queries/index.ts` (`getCircleFeedPageQuery`, `getConversationEventPageQuery`,
`getDmMessagesPageQuery`, their cursor twins, and the `getInitial*` wrappers), and `minPageSize`
comes from the exported `*_PAGE_SIZE` constants. Never inline a paginated query call in a surface
or prefetch — add or reuse a builder so both sides share one construction.

### Bottom-anchored lists (DMs)

The DM thread runs on the same `ZeroVirtualizer` with:

- `listDir="forward"` and `initialAnchor="end"`. An end anchor **requires** `count` — a
  count-less end anchor seeds bogus indices and wedges the renderer — so the mount is gated on
  the conversation row being complete AND the scroll container ref being bound:
  `{#if containerRef !== undefined && conversationQuery.details?.type === "complete"}`. Without
  the ref gate the core measures its own content div on instant (cache-hot) mounts and ratchets
  `pageSize` to the whole list.
- `anchoring="manual"` — native `overflow-anchor` scroll anchoring silently fails inside
  flex-column scrollers (the bottom-alignment filler), shifting content after prepends.
- `estimateStartRowAt={() => null}` — edge-only teleports. The core consults the estimator's
  value only for mid-list jumps; near-top/near-end jumps just need the option to exist. A
  value-interpolating estimator over uneven `createdAt` density overshoots into empty pages and
  wedges recovery.
- Always-on `useStickToBottom(() => virtualizer, () => ({ slack: 80 }))`; the post view uses the
  same hook gated on composer focus intent with a larger slack.

### Row interactivity gating

Feed, reply, notification, and DM rows render **static** first and upgrade via
`useRowInteractive(() => rowElement)` (dashboard hook over the package's `useRowUpgrades` +
`useRowVisibility`). Rows within an 800px band of the scroller upgrade a few per frame while
scrolling is calm; leaving a 1600px band downgrades them. Gate behavior on `interactive.ready`
— `live` timestamp props, presence, hover prefetch arming — but never structure:

- Menu machinery mounts once. Dropdown/context-menu Roots, Areas, and Triggers always render;
  readiness gates openability (`disabled={!interactive.ready}` on the Trigger/Area). A
  `{#if interactive.ready}` wrapper swap remounts the entire row subtree on every band crossing
  and paints as a visible flicker. Render menu *contents* only while open
  (`{#if contextMenuOpen}`).
- Children snippets never render zero-height. When a stitched relation is still missing
  (e.g. a feed event whose `post` has not streamed in), render the surface skeleton at the
  row's estimated height — a zero-height wrapper makes everything below it sweep through the
  viewport when the relation lands, and a collapsed row poisons anchor selection.
- Static and interactive variants of the same content must occupy identical boxes (see
  `packages/tiptap/AGENTS.md` for the per-node parity rules).

The visibility band uses the virtualizer's scroll element as its IntersectionObserver root — a
margin against the viewport does nothing inside an overflow scroller.

### Neighbour tri-state and row height stability

The shell passes `previousItem`/`nextItem` as a **tri-state**: a loaded row, `undefined` at a
proven list boundary (`index === 0`, or the last row with `atEnd`), or `null` when the
neighbour exists but is outside the loaded window. Rows derive boundary chrome (block ends,
group starts, day separators, footers) only from `undefined` or a *loaded* differing
neighbour — on `null` they render the **smaller** variant. Treating a window edge as a list
edge gives whichever row happens to be last ±9-32px of phantom chrome that flaps on every
window slide, and those flaps feed the anchoring compensation loop.

Row heights must not depend on window position or interactivity:

- `itemSize` approximates the surface's **median measured pitch**, not the skeleton
  (post view 180, feed 340, DMs 64). The core banks real measured pitches on eviction, so
  the estimate only prices never-visited rows — but a wildly wrong estimate still distorts
  teleport landings and permalink label estimates.
- Vertical rhythm between rows is **padding on the row content's outermost element**, never
  margins — margins collapse through the unstyled row wrapper and under-measure the pitch
  (the wrapper is what the core measures).
- The park invariant for probes and e2e is **visible-content stationarity**, never raw
  `scrollTop`: the core legitimately adjusts `scrollTop` while never-measured rows
  materialize above the viewport (anchoring keeps visible pixels pinned), and
  `scrollHeight` legitimately converges toward truth in either direction. Oscillation
  (direction reversals, height flaps on visible rows) is the bug signature. Use
  `observeParkStability` from `e2e/fixtures/virtualLists.ts` (see
  `e2e/authenticated/virtual/park.spec.ts`).
- Surfaces that can interpolate a row's absolute position provide `estimateRowIndex` (the
  inverse of `estimateStartRowAt`) so a settled permalink window re-bases into absolute
  space and `count` sizes the scrollbar immediately (DMs interpolate `createdAt` against
  the conversation's `createdAt`/`messageCount`).

### URL-hash permalinks

The four surfaces support `#reply-<id>` (and legacy
`#reply-<parent>-subreply-<child>`), `#conversation-<postId>`, `#message-<id>`, and
`#notification-<id>` hashes. Grammar lives in
`packages/effect/src/schema/replyPermalink.ts`; surfaces read it through
`usePermalinkHash(kind)` and pass the result as `permalinkID` — which must equal the
surface's **row key**, so the single query must resolve by that key
(`conversationEventByReplyId`, `circleEventByPostId`, `oneSingularMessage`,
`notifications.byId`). Pass `scrollState={target ? null : undefined}` on historyKey
surfaces — the core prefers a scroll restore over a permalink, and the explicit null
suppresses the restore while leaving persist-on-leave intact. Provide a
`permalinkNotFound` snippet — the shell renders it as a banner above the normally
loaded list (the core falls back to the surface's default anchor when the target is
missing), never as an exclusive branch. While the target row is unresolved the shell
renders the `skeleton` snippet immediately, so an uncached permalink never flashes the
top of the list. Landings center the target in the viewport. The shell stamps
`data-permalink-target` on the matching row wrapper; each surface marks its card root
with `data-permalink-ring` so the `app.css` pulse hugs the card's own border box and
radius — a new surface must add both or the highlight silently targets the full-width
row. The `(app)` layout's scroll-to-top skips navigations that carry a hash.

### Spacer tiles

Each surface sets a `spacer-tiles-*` class (`feed`, `reply`, `notification`, `dm`) whose CSS
paints skeleton-shaped SVG tiles into the virtualizer's spacers at `--zero-virtual-row-height`
pitch, so far-scroll gaps look like skeleton rows. Tile geometry must match the surface's real
skeleton component, which must match the real row's landmarks (the DM skeleton is
landmark-matched to `MessageGroup` — avatar 40px at (16,8), name bar at (64,8), text line at
(64,32), 64px pitch). When a row layout changes, update skeleton and tile together
(`app.css`; the generator script lives in session scratchpads — regenerate by hand if needed).

Skeletons are static. A materialization fade/veil/stagger system was built and then cancelled
(2026-08-06); do not reintroduce animated skeleton-to-content transitions — placeholder and
spacer pixels swap to real rows with no animation.

### Load-test data

`packages/database/scripts/` holds standalone load generators sharing doc builders in
`loadtestContent.ts`: `loadtest-heavy-posts.ts` (heavy Frens posts), `loadtest-replies.ts`
(the `loadtest-thread-post` mega thread with mentions/images/code/files and subreplies),
`loadtest-dms.ts` (heavy Bruno↔Austin messages appended after the seeded thread, conversation
counts rematerialized), and `loadtest-notifications.ts` (avatar, mosaic, reply/subreply
permalink, bare-avatar, and plain variants — run after `loadtest-replies`). Run all four with
`pnpm stack exec -- pnpm --filter @reintersect/database db:loadtest` so the current worktree's
database URL is inherited; the plain INSERTs do not require a stack reset. `pnpm stack e2e` runs
the generators after seeding its isolated E2E namespace. Counts come from `LOADTEST_*` env vars;
`LOADTEST_CLEAN=1` removes a script's rows. Images
use `https://picsum.photos/seed/...` URLs (never `/id/...` — the id space has holes).

## API-key settings data

Dashboard API-key screens subscribe to `queries.developer.apiKeys({})`, which reads Better Auth's
existing `apikey` table scoped by injected `userId`. Strictly decode `{ access, memberId }` from
each metadata string, filter the active member, and explicitly construct the display model. Never
spread raw synchronized rows into component props or forward their stored key/hash, permissions,
or rate-limit fields. Zero owns synchronization after create and revoke operations; do not add a
manual cache or refetch loop.

## Completion

- Confirm the component is under `ZeroProvider` and imports registered contracts from `@reintersect/zero`.
- Test loading, incomplete-with-data, complete, not-found, and error states where relevant.
- Test both client and server mutation failure paths for consequential writes.
- Run `pnpm --filter @reintersect/zero-svelte test` and `pnpm --filter @reintersect/zero-svelte typecheck`.
- For dashboard components, follow the `svelte-code-writer` and `svelte5-best-practices` skills and run the dashboard checks.
