---
name: zero-frontend
description: Reintersect Svelte Zero conventions. Use when reading synchronized data, invoking Zero mutations, building reactive query state, or using the virtualized list component with packages/zero-svelte and packages/zero-virtual-list.
---

# Zero in Svelte

`@reintersect/zero-svelte` owns the Svelte client, provider, reactive query wrapper, and mutation wrapper. `@reintersect/zero-virtual-list` owns the virtualized list component and its row contexts, over the runes adapter in `@reintersect/virtual-svelte`. The dashboard barrel at `$lib/components/zero` reexports both.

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

A dropped connection does **not** produce `error`. Zero leaves the query at `details.type ===
"unknown"`, so recovery logic gated on the error state never fires and the surface reads as
perpetually loading. Do not build reconnect handling on top of `error`.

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

There is one virtualized list: `ZeroVirtualList` from `@reintersect/zero-virtual-list`,
re-exported from `$lib/components/zero`. It scrolls inside an overflow element; there is no
window-scroll variant. Read `docs/packages/zero-virtual-list.mdx` before changing the package
itself, and `docs/packages/virtual-svelte.mdx` before touching scroll ownership.

```svelte
<ZeroVirtualList
  bind:controller
  getScrollElement={() => appShell.mainContent}
  historyKey={`notifications-${auth.memberId}`}
  listContextParams={{ archived: archivedStore.current, unread: unreadStore.current }}
  getSingleQuery={({ id }) => ({
    query: queries.notifications.byId({ id }),
    options: { ttl: "1m" },
  })}
  getPageQuery={({ limit, start, dir }) => ({
    query: getNotificationsPageQuery({
      isArchived: archivedStore.current,
      isRead: !unreadStore.current,
      limit,
      start,
      dir,
    }),
    options: { ttl: "1m" },
  })}
  toStartRow={({ id, createdAt }) => ({ id, createdAt })}
  getRowKey={({ id }) => id}
  permalinkID={permalink.id}
  pageSize={NOTIFICATIONS_PAGE_SIZE}
  itemSize={72}
>
  {#snippet children(notification, _index, previousNotification, nextNotification)}
    <NotificationItem {notification} {previousNotification} {nextNotification} />
  {/snippet}

  {#snippet listSkeleton()}
    <NotificationsSkeleton />
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}

  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-muted-foreground">That notification is no longer available.</p>
  {/snippet}

  {#snippet empty()}
    <NotificationsEmptyState />
  {/snippet}
</ZeroVirtualList>
```

Required behavior:

- `getPageQuery({ limit, start, dir })` and `getSingleQuery({ id })` both return
  `{ query, options? }`. `options` forwards to `useZeroQuery` unchanged; the binding adds nothing.
- `getSingleQuery` must resolve by the surface's **row key**, because permalinks and history
  restores both go through it.
- `toStartRow(row)` supplies the cursor shape the page query accepts; `getRowKey(row)` returns a
  stable unique ID.
- `listContextParams` is **required** and identity-compared. Pass the values the query closure
  captures; the component stabilizes the reference, but the content must change whenever those
  captured arguments do, or the list will not reset on a filter or sort change.
- `listDir` is the sort order of the visible list, not a page direction. Default `"backward"`
  (newest first); use `"forward"` for chronological threads.
- `historyKey` opts into Navigation-API scroll restoration and must be unique per list — two lists
  sharing a key overwrite each other's saved position.
- `pageSize` comes from the surface's `*_PAGE_SIZE` constant in `@reintersect/zero`. It must be a
  **constant**, never a `$derived` — it feeds `limit` straight into the live query, so a value that
  flips after mount discards the warm page and re-keys the query to a cold one.
- Reach the list with `bind:controller` bound to `$state.raw`, then read `controller.loadedRows`,
  `.complete`, `.total`, `.provenStart`, `.provenEnd`, and call `.scrollToIndex(index, { align })`.
- Paging is armed by **pixel distance** to a run edge, and the component pages in both directions
  on its own. Do not add manual scroll-position paging on top.

### The loaded-run model

The list holds exactly one contiguous run of loaded rows, with no holes and no synthesized
placeholder rows. `count` is the run's own length, not the collection's total. Consequences a
surface must respect:

- The list does not know a row's absolute index, so it cannot jump into an unloaded region by
  interpolation. A permalink or restore into cold data **resets** the run to a one-row island around
  the target and pages outward. Do not build UI that assumes a stable absolute index.
- `provenStart` / `provenEnd` mean a page came back short, so that end of the run is the end of the
  collection. An unproven edge carries a one-`itemSize` inset — that is the region the
  `edgeIndicator` snippet renders into.
- `itemSize` is load-bearing, not decorative. Freshly landed rows are unmeasured and are sized with
  it, so one landed page buys exactly `pageSize × itemSize` pixels of runway, and the paging
  lookahead is capped against that product. Set it to the surface's **median measured pitch**
  (feed 340, thread 200, DMs 96, notifications 72). A surface whose rows routinely measure far
  taller than `itemSize` has less margin before paging chains than its numbers suggest.

### The prefetch-shape law

The list's first page query is always `limit = pageSize`, `start: null`, and the boot direction
(`"backward"` for a backward list or an `initialAnchor="end"` list, `"forward"` for a forward list
entered at the start). A named query's identity is `h64(name + ":" + JSON.stringify(args))` — raw
`JSON.stringify`, no key canonicalization — so **caller key order is part of the hash** (and
`undefined`-valued keys are dropped). A prefetch with the same values in a different key order, a
different limit, or a missing `start: null` warms a parallel query and the surface still loads cold.

Every surface therefore builds its page queries through the shared canonical builders in
`packages/zero/src/queries/index.ts` (`getCircleFeedPageQuery`, `getConversationEventPageQuery`,
`getDmMessagesPageQuery`, `getNotificationsPageQuery`, and the `getInitial*` wrappers), and
`pageSize` comes from the exported `*_PAGE_SIZE` constants. Never inline a paginated query call in a
surface or a prefetch — add or reuse a builder so both sides share one construction.

### Bottom-anchored lists (DMs)

The DM thread runs on the same component with `listDir="forward"` and `initialAnchor="end"`. It
needs no `count` and no estimator: an end anchor seeds the run from the newest page and pages
backward from there.

The scroll container is a flex column with a `flex-grow` filler above the list, so short
conversations sit at the bottom. Chat-shaped surfaces that must follow new content use
`useFollowSoft({ getScrollElement, total, enabled })` — the post view enables it on composer-focus
intent, the DM view pins to the bottom directly.

`DM_MESSAGES_PAGE_SIZE` is 100 and fixed. A conversation with more unread than that does not
auto-jump to the unread divider on open; the divider appears as the reader pages up. Do not
reintroduce an unread-derived page size — it re-keys the live query mid-mount.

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

The visibility band uses the list's scroll element as its IntersectionObserver root — a
margin against the viewport does nothing inside an overflow scroller.

### Neighbour tri-state and row height stability

`children` receives `(item, index, previousItem, nextItem)` where the neighbours are a
**tri-state**: a loaded row, `undefined` at a proven list boundary, or `null` when the neighbour
exists but is outside the loaded run. Rows derive boundary chrome (block ends, group starts, day
separators, footers) only from `undefined` or a *loaded* differing neighbour — on `null` they
render the **smaller** variant. Treating a run edge as a list edge gives whichever row happens to
be last ±9-32px of phantom chrome that flaps every time the run grows, and those flaps feed the
scroll-compensation loop.

Row heights must not depend on run position or interactivity:

- Vertical rhythm between rows is **padding on the row content's outermost element**, never
  margins — margins collapse through the unstyled row wrapper and under-measure the pitch
  (the wrapper is what gets measured).
- The park invariant for probes and e2e is **visible-content stationarity**, never raw
  `scrollTop`: the list legitimately adjusts `scrollTop` while never-measured rows materialize
  above the viewport (anchoring keeps visible pixels pinned), and `scrollHeight` legitimately
  converges toward truth in either direction. Oscillation (direction reversals, height flaps on
  visible rows) is the bug signature. Use `observeParkStability` from
  `apps/dashboard/e2e/fixtures/virtualLists.ts` (see `apps/dashboard/e2e/authenticated/virtual/`).
- Rendered is not visible. Overscan rows are ordinary absolutely-positioned wrappers outside the
  viewport, and Playwright counts them as visible because they have a box. A DOM-order locator
  (`.first()`) therefore picks a row the reader cannot see once a list is parked mid-list, and
  `scrollIntoViewIfNeeded` on one shifts the range, mounts a fresh overscan band above it, and
  re-resolves the live locator onto *another* off-screen row — an unbounded chase that burns the
  whole test timeout instead of failing. Select by geometry with `onscreenLinkHref` and pin the
  click to a concrete attribute. Measure the `[data-vrow-key]` wrapper, never the anchor inside
  it: row links are `display: contents` and report an all-zero rect.

### The composer overlay layer

The list's `overlay` snippet renders inside the sizer above every row and receives an
`OverlayGeometry` param (`topOf(key)` / `sizeOf(key)`). The post view's thread composer lives
there so `isBlockEnd` migrating the footer between rows never remounts the tiptap editor —
caret, undo, suggestion popups, IME composition, and pending uploads all survive arrivals.
Rules when touching this layer:

- Geometry comes from the snippet param, never from `startOfIndex` (not reactive) or DOM
  probing. `topOf` matches the row wrapper's `style.top` in the same flush; both return `null`
  off-window — hold the row key with `useComposerAnchor()` (reachable from overlay content;
  snippet-instantiated components resolve context from the render site) to pin it in range.
- Overlay content hides with `display: none`, never `visibility` — the landing veil hides the
  sizer through inherited visibility. When the slot vanishes while focused, freeze at the last
  position instead of hiding (hiding blurs the editor).
- The block-end row's `ThreadFooter` renders only a `data-thread-composer-slot` spacer whose
  height mirrors the overlay host's measured height through `ThreadComposerState`; the host
  positions itself at row top + slot offset. Give the host a transparent background so the
  thread card and permalink ring show through.
- The closed-composer path must register **zero** observers and slots — the endPark spec gates
  ResizeObserver churn on a post view that never opens a composer.
- While a thread composer is open, its overlay host owns the one `useTyping` instance (pulse
  and typers display); the footer gates its own hook's scope to `null` because a destroyed
  hook's cleanup calls store-global `stopTyping` and would cancel the host's live pulse.
- Focus intent is a consumed-signal pair in `ThreadComposerState` (survives list re-keys);
  hosts never configure tiptap `autofocus` — a fresh editor's draft restore already leaves the
  selection at the end, so `tiptap.focus(undefined, ...)` lands there without stealing focus
  on epoch remounts.
- Scroll stationarity comes from `useOverlayPin({ top, active })` and nowhere else: the host
  passes its placement's sizer-space top (`null` while hidden) and the structural engagement
  predicate `focusWithinHost || emojiPickerOpen || sendRecentlyArmed`. No timers:
  `focusWithinHost` is DOM truth from `onfocusin`/`onfocusout` on the host root (covers the
  editor, every action button, the attach dialog, and mention/slash menus, which keep DOM
  focus in the editor); `emojiPickerOpen` is plumbed up from the actions because the picker
  portals focus out of the host; `sendRecentlyArmed` is a `performance.now()` timestamp set
  as `handleSend`'s first statement and read lazily in the thunks, which makes own-send pin
  by construction for button, Enter, and Cmd+Enter alike. Never gate engagement on
  `tiptap.isFocused` — it is revision-backed and re-fires consumers on every transaction,
  including the send's own `clear()`. `handleSend` ends with a refocus
  (`scrollIntoView: false`) so a mouse send does not strand focus on `body` when the send
  button disables.
- The engagement predicate also drives the composer-anchor hold and the placement freeze, so
  a popover blur cannot evict the row from the render range or hide the frozen overlay
  mid-interaction. The hold doubles as the scroll-authority signal: while held and in-view,
  the list runs live-window splices bare (no prepend restore) and the pin owns stationarity —
  see the zero-virtual-list docs' overlay section.
- On slot migration the host synchronously remeasures the outgoing block-end row through
  `useRowRemeasure()` (capture the row via `closest("[data-vrow-key]")` while the slot is
  still connected). Without it the old row's shrink arrives one ResizeObserver frame late and
  everything above the composer visibly twitches by the spacer height.
- Do not wire thread-composer focus into `useFollowSoft`/sticky intent — the composer anchor
  already pins the focused thread; follow-soft would yank the viewport to the bottom on
  unrelated arrivals.
- Every open host holds `queries.replies.replyPresenceById` on its root (`ttl: "1m"`). The
  active query pins the root comment row in the replica — the windowed events query
  (`ttl: "1m"`) can evict it mid-compose, and `comment.create`'s optimistic parent lookup
  dies on a missing row with an unpushed `NoSuchElementException`. Its `notFound`
  (`complete && empty`, still `false` on a dead socket) is the deletion signal: a
  transition-compared `watch` runs `tiptap.clear()` (synchronously persists the empty draft;
  editor destroy never re-persists) → `typing.stopTyping()` (clear can re-arm typing) →
  toast → `composer.close(rootReplyId)`, and `handleSend` no-ops while `notFound`.
  `close()` deletes the signal/height maps but never `#slots` — slot lifecycle belongs to the
  footer attachment. The presence query takes literal `postId` + `teamId` args so both
  `whereExists` levels are scalar-resolvable via `hasAccessToTeam` (see `zero-scalar-check`;
  a bare comment id cannot prove the chain and would read as empty). The pins assume
  post→team immutability — a post-move feature must revisit `replyPresenceById`, because a
  drifted pin resolves empty and reads as thread deletion.

### URL-hash permalinks

The four surfaces support `#reply-<id>` (and legacy `#reply-<parent>-subreply-<child>`),
`#conversation-<postId>`, `#message-<id>`, and `#notification-<id>` hashes. Grammar lives in
`packages/effect/src/schema/replyPermalink.ts`; surfaces read it through `usePermalinkHash(kind)`
and pass the result as `permalinkID` — which must equal the surface's **row key**, so the single
query must resolve by that key (`conversationEventByReplyId`, `circleEventByPostId`,
`oneSingularMessage`, `notifications.byId`).

- A permalink takes precedence over a history restore automatically; surfaces do not suppress the
  restore by hand.
- Provide a `permalinkNotFound` snippet — it renders as a banner above the normally loaded list,
  never as an exclusive branch. An unresolvable target gives up after a bounded timeout rather than
  blocking the list forever.
- While the target is unresolved the list is veiled and renders `listSkeleton`, so an uncached
  permalink never flashes the top of the list. Landings center the target and unveil after a few
  stable frames.
- The list stamps `data-permalink-target` on the matching row wrapper; each surface marks its card
  root with `data-permalink-ring` so the `app.css` pulse hugs the card's own border box and radius.
  A new surface must add both or the highlight silently targets the full-width row wrapper.
- The `(app)` layout's scroll-to-top skips navigations that carry a hash.

### Skeletons and edge indicators

Two states, and only two:

- `listSkeleton` renders when there is nothing to show yet — an empty run that is still loading, or
  a veiled permalink/restore landing. It is delayed, so a warm mount never flashes it.
- `edgeIndicator(edge)` renders inside the one-`itemSize` inset at an unproven edge, and only after
  a delay, so ordinary paging shows nothing at all. It is a spinner, not a row skeleton.

There are no in-list skeleton rows, no spacer tiles, and no unloaded-region painting — the run has
no holes to paint. Skeletons are static: a materialization fade/veil/stagger system was built and
then cancelled (2026-08-06); do not reintroduce animated skeleton-to-content transitions.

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
`LOADTEST_CLEAN=1` removes a script's rows. Images use `https://picsum.photos/seed/...` URLs
(never `/id/...` — the id space has holes).

Load-test rows are unusually uniform. Notification rows measure 64-72px there but 96-104px with a
date separator, which a dense same-day seed rarely produces — so a real inbox can sit well above
the seeded mean. Do not treat "fine on load-test data" as proof for anything that depends on
measured row height.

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
- For list changes, run `pnpm --filter @reintersect/zero-virtual-list test` and
  `pnpm --filter @reintersect/virtual-svelte test`.
- For dashboard components, follow the `svelte-code-writer` and `svelte5-best-practices` skills and run the dashboard checks.
