---
name: zero-frontend
description: Reintersect Svelte Zero conventions for synchronized reads, registered mutations, reactive query states, provider lifecycle, and virtualized lists. Use when building or debugging dashboard UI backed by packages/zero-svelte or packages/zero-virtual-list.
---

# Zero In Svelte

Use the contextual Zero client for dashboard reads and authenticated page mutations when its
identity and runtime fit. Choose another boundary only for a concrete constraint, such as a
service worker that cannot own member/workspace context.

Load `zero-queries` when changing query definitions, `zero-mutations` when changing mutators or
server overrides, and both Svelte skills before editing components.

## Ownership

| Concern | Owner |
| --- | --- |
| Registered queries and mutators | `@reintersect/zero` |
| Svelte provider, query wrapper, and mutation wrapper | `@reintersect/zero-svelte` |
| Virtualized Zero list | `@reintersect/zero-virtual-list` |
| Svelte virtualizer adapter | `@reintersect/virtual-svelte` |
| Dashboard reexports | `$lib/components/zero` |

Inspect current exports and a nearby consumer before adding an adapter. Do not construct a second
Zero instance, mirror synchronized rows into another cache, or manually invalidate Zero after a
mutation.

## Context and reads

- Acquire `useZero()` and `useZeroQuery()` from the established dashboard boundary.
- Pass resource arguments only. ZeroProvider supplies member, organization, and user identity.
- Never pass session identity as a query argument.
- Return `undefined` from a query getter to disable a conditional query.
- Use callback context only when local query choice genuinely depends on it.
- Let context-owned utilities acquire Zero rather than accepting a client dependency bag.

## Query states

Render the reactive query's distinct states:

| State | Meaning |
| --- | --- |
| `loading` | Incomplete with no rows yet |
| `incompleteWithData` | Cached or optimistic rows while server completeness is unknown |
| `notFound` | Complete singular absence or empty collection |
| `error` | Query result is an error |
| `current` | Current row or collection |

A dropped connection can remain incomplete/unknown without producing `error`. Do not build
reconnection solely around the error branch, and do not hide cached rows just because completeness
is pending.

## Mutations

- Declare mutations at component initialization with `useZeroMutation` from
  `$lib/components/zero`; call sites are bare `void mutation.mutate(args)` with no `try/catch`
  and no `server.catch`.
- Put lifecycle policy at the declaration: `errorMessage` for the user-facing failure toast
  (or `notifyError: false` when `onError` shows its own message),
  `onSuccess` for optimistic continuation, `onServerFailure` and `onServerSettled` for late
  server outcomes, and `settlement: "authoritative"` when success must wait for the server.
- Drive disabled and spinner state from `mutation.isPending`, or from `isPendingFor(key)` with a
  `key` extractor when one declaration serves many rows.
- Use `z.mutateRaw(...)` only for flows that cannot declare a hook at component init or that
  genuinely consume Zero's raw `{ client, server }` promises; inspect each resolved result's
  `type` discriminant, since settlement alone is not success.
- Preserve editable input until the relevant phase succeeds.
- Let synchronization update active reads. Do not add refetch loops or cache invalidation.
- Read the dashboard-handling section of `zero-mutations` for full lifecycle semantics.

## Route specialized work

| Need | Read |
| --- | --- |
| Virtual lists, pagination, measurement, skeletons, or row interaction | `references/virtual-lists.md` |
| Conversation rows, composer overlays, permalink targets, or scroll-to-item navigation | `references/threaded-lists-and-navigation.md` |
| Hidden-page wake-up, provider lifecycle, service-worker bridge, or logout cleanup | `references/wake-up-and-lifecycle.md` |
| Push display or worker changes | Load `web-push` |

For ordinary query rendering or mutation handling, do not load the specialized references.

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

The default virtualized list is `ZeroVirtualList` from `@reintersect/zero-virtual-list`,
re-exported from `$lib/components/zero`. It scrolls inside an overflow element; there is no
window-scroll variant. Its sibling shell `ZeroVirtualListTailed` adds `tailRows`,
`isTailRowRetired`, and `endInset` for agent chat only, where the newest rows are local state that
is not yet a Zero row (live segment rows and pending sends); no other surface may opt into a tail.
The tail is not append-only: with `compareRows`, `CompositeRows` merges each tail row into the run
at its sorted position. Read `docs/packages/zero-virtual-list.mdx` before changing the package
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

A row that holds open inline UI, such as a rename editor or an open role select, stays mounted
when its key is in `pinnedRowKeys`: a loaded pinned row keeps rendering and measuring at its
virtual position while the reader scrolls it out of range. Keys that are not loaded are ignored,
so a pin never fetches, lands, or pages. Pass keys exactly as `getRowKey` returns them, derive the
list from the open-editor state so the pin clears when the editor closes, and use
`controller.ensureVisible` rather than a pin to bring a row into view.

A row that needs a read of its own before it can paint whole is held, never painted half and
patched. Circle chat's card chips and the app log's moved-thread titles are the examples: each
reads a shared row once per distinct id with its own `.one()` query (never under the row, see the
`zero-queries` fan-out checklist), and a bounded preload such as `circleChat.recentCards` warms
those reads. Until a row's reads settle, put its key in `hiddenRowKeys`: the list leaves it out of
the visible run and the tail as if it weren't loaded, so nothing paints and nothing shifts when the
read lands.

- A row that has already painted keeps its last version while a newer read is pending; never hide
  it again.
- Never hide the landing or permalink target.
- Cap the wait, then paint without the read (circle chat: `STREAM_CARD_WAIT_MS`, 2 s).
- Cover an opening or landing with one veil until every read in the window settles, rather than
  revealing rows one by one. A page that arrives later joins whole.

`StreamCards` (`circleChat/chat/streamCards.svelte.ts`) is the reference: per-conversation readers
register into a map, `heldKeys` feeds `hiddenRowKeys`, `veiled` keeps one skeleton veil up from
opening or landing until the window settles plus two frames, and `decorate` (the `ChatRowViews`
stage that calls `withMessageCards`) applies the cards. `AppLogRelease`
(`circleChat/apps/appLogRelease.svelte.ts`) holds each newly arrived app log page the same way.
See [Circle chat: Cards per conversation](/architecture/circle-chat#cards-per-conversation) in
`docs/architecture/circle-chat.mdx`.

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
  (feed 340, thread 200, notifications 72). A surface whose rows routinely measure far
  taller than `itemSize` has less margin before paging chains than its numbers suggest. A surface
  that passes `estimateRowSize` (agent chat at 96, circle chat and DMs at 51) keeps `itemSize`
  at or below the mean estimated pitch instead; see "Agent chat rows" below.
- Estimate rows exactly where the row's own data allows. A first measure that differs from the
  estimate makes `resizeItem` write a scroll correction for rows above the fold and flush Svelte
  synchronously once per row, which was 100–300ms of a dev flick on chat and DMs. Circle chat
  and DMs share `chat/chatRowEstimate.ts` (message 51, grouped 25, reply or app invocation line +20
  (once, an app answer shows only the invocation line), reactions +38,
  chip or reminder line +28, divider +40, anchor 144, move link row 30): DMs map their rows
  through `dms/chatRows.ts` first. Both price rows from their neighbours and fall back to
  `itemSize` for trays, images, calls, move request cards and other variable content. A message
  holding an integration block adds the block's height from its preloaded tree
  (`chat/blockTreeEstimate.ts`: frame, header, flow gaps, table pages, chart and image boxes), or from
  its title and summary when the page holds no row for it, less the text line when the message is
  only blocks; the pane estimate uses the same pricing. The chip or
  reminder line is not on the row: each list calls `provideChatExtras` once
  (`chatSurface/chatExtras.svelte.ts`) and passes its `has` to the estimate as `hasExtras`, so a
  message is priced with the line exactly when the list-level map holds a promise or a reminder
  for it. The pane's `pane/paneRowEstimate.ts` adds the same +28.

### Row liveness, rowSync, and the park window

A row re-renders edits only while its originating Zero view is alive. Live-window rows are living
proxies; rows paged in by the edge pagers come from transient views that die after keepalive, so
they are frozen snapshots. The list closes this gap in two layers, and surfaces must wire the
first one:

- **rowSync (self-actions, mandatory wiring).** After a client-accepted mutation on a row, call
  `useRowSync()` (from row content) or `controller.remove` / `controller.refresh` (from the owning
  surface): delete flows call `remove(keys)` — reply deletion computes the event **subtree** keys
  via `subtreeRange(event.sortPath)`; edit flows call `refresh(key)` after `editDrafts.confirm`;
  sends that land outside a proven tail call `refresh(id, { allowInsert: true })` and require the
  list's `compareRows` prop (the thread passes a `sortPath` comparator). Delete dialogs also cancel
  the row's `editDrafts` key on client success.
- **The park pager (remote changes, automatic).** One live window covers the parked viewport and
  absorbs remote edits, deletes, and interior inserts on scroll-calm — including after permalink
  landings where the entry edge is unproven. It announces `virt:park` on the scroll element, never
  `virt:page`; e2e paging-discipline assertions must not count park traffic (the virt-events
  fixture captures the two streams separately).
- **memoKey convention.** Static-content memo keys are `` `${id}:${updatedAt}` `` — never
  `editedAt ?? createdAt`. Every edit mutator bumps `updatedAt`, and creates set it to `createdAt`,
  so the key rotates exactly when content changes. A stale-shaped memo key hides content changes on
  absorbed rows.
- Filtered surfaces own the match decision: the notifications list decides remove-vs-refresh with
  the pure `notificationMatchesFilters` helper when a row's status mutation changes whether it
  matches the active filters.

### The prefetch-shape law

The list's first page query is always `limit = pageSize`, `start: null`, and the boot direction
(`"backward"` for a backward list or an `initialAnchor="end"` list, `"forward"` for a forward list
entered at the start). A named query's identity is `h64(name + ":" + JSON.stringify(args))` — raw
`JSON.stringify`, no key canonicalization — so **caller key order is part of the hash** (and
`undefined`-valued keys are dropped). A prefetch with the same values in a different key order, a
different limit, or a missing `start: null` warms a parallel query and the surface still loads cold.

Every surface therefore builds its page queries through the shared canonical builders in
`packages/zero/src/queries/index.ts` (`getCircleFeedPageQuery`, `getConversationEventPageQuery`,
`getAgentConversationEventPageQuery`, `getAgentConversationsPageQuery`, `getDmMessagesPageQuery`,
`getNotificationsPageQuery`, and the `getInitial*` wrappers), and
`pageSize` comes from the exported `*_PAGE_SIZE` constants. Never inline a paginated query call in a
surface or a prefetch — add or reuse a builder so both sides share one construction.

### Preload policy

Full rules: `docs/architecture/zero.mdx`, "Preload policy". In short:

- **Identity.** `usePrefetch` keys on query identity (name plus args, or the ZQL hash) and TTL, not
  object identity, so a request rebuilt with the same name and args keeps its preload.

- **Intent.** Navigation targets use `usePrefetchIntent` from `$lib/prefetches/usePrefetchIntent.svelte`
  and gate `usePrefetch` on `intent.active`. Hover arms after a 150 ms rest following real pointer
  movement (`PREFETCH_INTENT_REST_MS`); `focusin` and primary `pointerdown` arm at once; touch never
  arms hover. Circle chat pane openers attach the shell's `PaneIntent`
  (`{@attach interaction.paneIntent?.attach({ postId, replyId })}`; only hosts that open the pane in
  place inject one); the shell owns the one `useCirclePanePrefetch`. A list of links to one kind of
  destination shares one `createRouteIntent()` (settings nav). Both are single-slot `SlotIntent`s
  from `$lib/prefetches/slotIntent.svelte`. Never mount a prefetch hook per row.
- **Code.** SvelteKit's body-level hover preload already loads route code for every `<a href>`.
  Never call `preloadCode` for an anchor and never use viewport or eager code preloads. `goto`
  buttons use `preloadRouteCode({ route, href })` on intent. Anchors that open the pane in place
  carry `data-sveltekit-preload-data="off"`.
- **Args.** Copy the destination's first-paint query construction exactly (prefetch-shape law);
  intent preloads use `INTENT_PREFETCH_TTL`.
- **Budget.** `intentLeases` (two slots, LRU) is shared by every intent owner; the oldest is revoked
  when a third arms. Release is not cancellation (Zero keeps the query for its TTL), so the rest
  gate is what prevents storms.
- **No storms.** No per-visible-row, per-mounted-row, on-scroll or whole-list-on-mount preloads.
  App-wide warmers wait for idle and the startup reveal (`AppPrefetches`).
  One approved exception: Activity warms the panes of the first 8 unread rows in list order once
  the list is idle (`ActivityUnreadPrefetch`; native `activityLikelyPrefetchJobs`), by Austin's
  decision of 23 October 2026. It is bounded, unread-only and never visible-row based; read the
  exception under "Preload policy" in `docs/architecture/zero.mdx` before adding any other
  list-load preload.
- **Check it.** In development, `__reintersectPreloads.counts` in the browser console reports held,
  in-flight and started preloads; `localStorage["reintersect:preload-debug"] = "1"` logs each one.

### Bottom-anchored lists (DMs)

The DM thread runs on the same component with `listDir="forward"` and `initialAnchor="end"`. It
needs no `count`: an end anchor seeds the run from the newest page and pages backward from there.

The DM scroll container is a flex column with a `flex-grow` filler above the list, so short DM
threads sit at the bottom. That filler is DM-only — the agent chat deliberately omits it so a
conversation that fits the viewport reads from the top of the scroller, and leans on `EndFollow`
alone once content overflows. Chat-shaped surfaces that must follow new content use
`useFollowSoft({ getScrollElement, total, enabled })`; the DM view pins to the bottom directly.
The floating post composer does not enable bottom-following when it receives focus.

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
- Long lists share one menu. Circle chat and Conversations wrap the list in a single
  `DropdownContextMenu.Root` + `Area` (`ChatListMenu`, `ConversationListMenu`) and keep the open row
  in a `ListRowMenu` (`circleChat/listRowMenu.svelte.ts`): rows register `(id, () => row)` from an
  effect keyed on a `$derived` id (so data updates never re-register and close the menu), the "…"
  is a plain button wrapped in `DropdownContextMenu.Button` that calls `openFrom(id)` first, and
  `shouldOpen` resolves the row from the event target's row attribute. Right-click works on rows
  that have not gone live, and the per-row Bits Roots, Areas and Triggers disappear from mount.
- Static stand-ins must be the final pixels: `Timestamp live={false}` (plain `<time>`),
  `FacehashAvatar` without an image (plain spans), `StatusChip` before hover (plain button). Paint
  presence from the set already in memory; nothing visible may pop in when a row goes live.
- Going live is not engaging. Controls a reader never sees until they touch the row stay cheap
  after the upgrade too: `ChatMessageActions` renders raw stand-in `<button>`s (same classes and
  labels, no `Button`, icon, tooltip or Bits trigger) until the row is hovered, a toolbar button
  takes focus, or the picker opens, then swaps in place with a focus handoff (and replays a click
  on "…"); `ChatReactions` keeps its add-reaction stand-in until that button is hovered, focused
  or clicked; `MemberHoverCard` creates its hover and prefetch state on the first pointer or focus
  event. Rows mount `ChatReactions`, `ChatMessageExtras` and the per-message reference host only
  when the row has reactions, extras or a reference block.
- Fast flings need a resting runway: chat and Conversations mount 800px of rows past each edge
  (`overscan={Math.ceil(800 / itemSize)}`). Circle chat and DMs start at an overscan of 1 and widen
  to that runway 250ms after mount (`useSettledOverscan` in `circleChat/chat/chatScroller.svelte.ts`),
  as agent chat does, so the first paint mounts only the visible rows. A velocity-scaled runway
  measured no better and worsened p95 frames; it is not used.
- A static stand-in that swaps to an interactive one on hover or focus must hand focus over to the
  new element and must not swap under a touch: a touch's pointer events stay on the element it
  started on, so a swap on `pointerenter` swallows the tap. Arm on mouse `pointerenter`, on keyboard
  focus (with a focus handoff), and on click (`ChatReactions`, `ChatTimestamp`).
- Children snippets never render zero-height. When a stitched relation is still missing
  (e.g. a feed event whose `post` has not streamed in), render the surface skeleton at the
  row's estimated height — a zero-height wrapper makes everything below it sweep through the
  viewport when the relation lands, and a collapsed row poisons anchor selection.
- Static and interactive variants of the same content must occupy identical boxes (see
  `packages/tiptap-svelte/AGENTS.md` for the per-node parity rules).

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

The tri-state answers **geometry** questions only. Never derive identity or liveness from it — "is
this the newest message", "is this turn still running", "should this row shimmer". Compare the row
key against a surface-level id instead, because an unproven edge makes *every* row report `null` at
once, so a `nextItem === undefined` test silently reads as "nothing is last" for the whole list.
Measured on the agent chat: a permalink landing calls `run.reset`, `provenEnd` goes false, and the
streaming row collapsed from a 132px `Working... (8s)` to a blank 96px box mid-stream, because
`turnActive` read false everywhere and the old client-side segmenter dropped the pending chain.
The pending chain is now a persisted row: `pendingTurnRows` writes the placeholder's anchor-0
chain, and only the row builder's `settled` mode (`transcriptRows({ settled: true })` in
`packages/database/src/agentTranscript/rows.ts`, which the writer uses when it seals a turn) drops
a trailing chain that holds nothing but hidden items. Liveness still comes from `TurnView.turnActive`,
never from a neighbour. Under `ZeroVirtualListTailed` a tail row in the last composite position
proves that end on its own, because nothing sorts after the live tail.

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

### Agent chat rows

`conversation/AgentMessageList.svelte` renders one virtual row per transcript segment, not one per
turn, and `rows/AgentRow.svelte` dispatches on `classifyAgentRow` (`model/agentRow.ts`):

| Row | Event | Key |
| --- | --- | --- |
| `UserMessage` | root event with `userMessage` | `userMessage.id` |
| `TurnHeadRow` | root event with `assistantMessage` and no `parentId` | `assistantMessage.id`, where permalinks resolve |
| `ChainSegmentRow`, `TextSegmentRow`, `DataSegmentRow` (error, update, outcome), `TurnFooterRow` | segment child event with `assistantSegment` | `transcriptSegmentKey(assistantMessageId, anchor)` |
| `ContextCompactionRow` | root event whose `systemEvent.kind` is `compaction` | the event id |

- **Query branches.** `queries.ai.conversationEvents`, always built through
  `getAgentConversationEventPageQuery` with `AGENT_CONVERSATION_EVENTS_PAGE_SIZE` (60), orders by
  `sortPath` and ORs four branches: `userMessageId`, `assistantMessageId`, and a compaction
  `systemEvent` match root events, and `assistantSegmentId` matches the segment child events, which
  carry `.related("assistantSegment")` with the segment's own `assistantMessage`. A child's
  `sortPath` is its parent's plus a ULID, so a turn's segments sort straight after its head.
  `ConversationTurns` reads turn state from the root-only `getInitialAgentConversationMessagesQuery`
  (`parentId IS NULL`), never from the loaded run.
- **Tail.** `core.turns.listTailRows` is `LiveTurns.liveRows(lastAssistantMessageId)` plus
  `PendingUserRows` (sends Zero has not rooted yet, which mint a `sortPath` after the latest root).
  `compareRows={compareAgentRows}` (`sortPath`, then `id`) makes the tail a sorted merge, so each
  live row lands at its `sortPath` among the run rows, before its turn's footer, which
  `pendingTurnRows` persisted with the placeholder. `isTailRowRetired` releases a held row that
  is not a segment, belongs to an older turn, or sits at or below the persisted
  `transcriptSummary.lastSegment.anchor`.
- **Tiered fetch.** A closed chain fetches nothing: its header renders from
  `assistantSegment.summary`. `ChainSegmentRow` subscribes to `getAgentChainItemsQuery` only while
  the chain is open or its close animation is still present, only for a persisted chain with
  `summary.itemCount > 0`, and arms a `usePrefetch` of the same builder on trigger intent once the
  row is interactive. Items render from their `preview`. Detail is fetched per item:
  `useChainItemDetail` reads `getAgentChainItemDetailQuery` for one item only while that item's own
  disclosure is open (or auto-opens), and `useChainItemDetailPrefetch` arms on its trigger. A live
  item renders its streamed part and fetches nothing. Never widen either query to warm a whole turn.
- **Stored outputs.** A detail whose output is marked stored (`isStoredToolOutput`: every
  `ExecuteConnectorTools` call and any tool output over 256 KB) gets exactly one more fetch, the
  full output from `GET /chat/:id/items/:itemId/output`, made by `useItemDetail` only while the
  item is open, cached per item for the session in an unpersisted TanStack query, and restored into
  the part. Until it lands, the detail is `loading` and `detail.stored` holds the reduced part for
  the summary. `Conversation.svelte` provides the loader with `provideStoredItemOutputs()`; any
  surface that renders chain rows outside its tree must call it too. Without it the detail reports
  `ready` with only the reduced summary (`stored.status` undefined) and the full output never
  loads. Do not sync full outputs through Zero to avoid the fetch.
- **Row heights.**
  - No row renders 0px. `TurnHeadRow` is an 8px (`h-2`) spacer that also hosts the permalink ring,
    a held error segment keeps `h-2`, and a chain without items still renders its label line.
  - `estimateRowSize={estimateAgentRowSize}` (`model/agentRowLayout.ts`) prices unmeasured rows per
    kind: turn head 8, user 96; a chain's header 28 at anchor 0 and 44 otherwise, plus 12 and 28 per
    item while it is the live turn's open chain, and 8 for an incomplete chain with no items; text
    24 per 85 characters plus 16, plus 58 for a main agent message's chrome; a quiet note (a
    `recovered` `data-agentError`) 32 and any other error, update or outcome row 96; footer 96, 56
    when compact, 8 when another reply continues below, plus 36 for reactions on a settled turn;
    compaction 36; execute kickoff card 116, plus 56 with its note. Update it when a row's layout
    changes.
  - `itemSize` stays 96 (`AGENT_MESSAGE_ITEM_SIZE`), at or below the mean pitch, because the paging
    cap still reads `pageSize × itemSize`; raising it toward a whole turn's height makes paging
    chain.
  - Rhythm is row padding: `ChainSegmentRow` pads `pt-0` at anchor 0 and `pt-4` otherwise, plus
    `pb-2`, and the turn head's 8px sits above a turn's opening chain.
  - `measureRow` remeasures a row on `animationend` and `transitionend`
    (`packages/virtual-svelte/src/measureRow.attachment.ts`), so a chain collapse or reveal that
    settles while a programmatic scroll skipped its ResizeObserver delivery lands at its final
    height. Keep collapsible and reveal animations inside the row element.
- **Permalinks and overscan.** `groupEndKey={agentTurnEndKey}` maps a turn head to its footer key,
  so a `#agent-<id>` landing centers or top-aligns the whole turn, and `TurnHeadRow` sizes the
  `data-permalink-ring` from `controller.spanOf(messageId)`. Overscan mounts at 1 and widens to 12
  after 250ms.

### The floating post composer

`PostView` owns one `CreateNewPostReply` editor outside the virtualized rows. Selecting a
thread updates `ThreadComposerState` without remounting the editor or replacing its post-scoped
draft. Text, selection, undo history, and pending attachments survive target changes and incoming
replies. Do not reintroduce per-thread editor hosts, row spacers, or list overlay pins.

- `FloatingReplyComposer` is positioned by `floatingReplyPane`; the post view passes its measured
  height through `viewportInsetBottom` and an end spacer so navigation accounts for covered rows.
- `ThreadFooter` displays inline typing for other threads and suppresses the selected thread's
  duplicate indicator. The floating composer owns typing for its selected thread or the post.
- Keep the selected target's conversation-event query subscribed. Loaded cached rows can make the
  editor available before server completeness; only confirmed absence clears an unavailable target.
- Changing the target preserves the draft. Removing a target falls back to the post with a notice,
  rather than discarding the document. Old per-thread drafts are not restored.
- A completed send uses `controller.refresh(id, { allowInsert: true })` and `ensureVisible(id)`;
  do not highlight the author's own reply or move the viewport when it is already visible.
- Preserve the editor's focus state when clearing the target. Mobile sends blur the editor, while
  desktop sends retain focus. Empty Escape returns to the post after editor menus handle the key.

### URL-hash permalinks

The five surfaces support `#reply-<id>` (and legacy `#reply-<parent>-subreply-<child>`),
`#conversation-<postId>`, `#message-<id>`, `#agent-<id>`, and `#notification-<id>` hashes. Grammar
lives in `packages/effect/src/schema/replyPermalink.ts`; surfaces read it through
`usePermalinkHash(kind)` and pass the result as `permalinkID`, which must equal the surface's
**row key**, so the single query must resolve by that key (`conversationEventByReplyId`,
`circleEventByPostId`, `oneSingularMessage`, `ai.conversationEventByMessageId`,
`notifications.byId`).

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
`@reintersect/database/loadtestContent`: `loadtest-heavy-posts.ts` (heavy Frens posts),
`loadtest-replies.ts` (the `loadtest-thread-post` mega thread with mentions/images/code/files and
subreplies), `loadtest-dms.ts` (heavy Bruno↔Austin messages appended after the seeded thread,
conversation counts rematerialized), `loadtest-notifications.ts` (avatar, mosaic, reply/subreply
permalink, bare-avatar, and plain variants — run after `loadtest-replies`), `loadtest-agents.ts`
(the `loadtestagentconversation` transcript), `loadtest-agent-conversations.ts` (many short
conversations for `/agents/all`), and `loadtest-agent-coding-turn.ts` (the
`loadtestagentcodingturns` conversation: three settled 50-step coding turns written as tier rows
through `transcriptRows`, from `codingTurnParts.ts`). Run all seven with
`pnpm stack exec -- pnpm --filter @reintersect/database db:loadtest` so the current worktree's
database URL is inherited; the plain INSERTs do not require a stack reset. `pnpm stack e2e` runs
the generators after seeding its isolated E2E namespace. A new generator must be registered in
**both** `packages/database/package.json` (`db:loadtest`) and `packages/dev-stack/src/e2e.ts`.
Counts come from `LOADTEST_*` env vars, which also need a `globalPassThroughEnv` entry in
`turbo.json`; `LOADTEST_CLEAN=1` removes a script's rows. Images use
`https://picsum.photos/seed/...` URLs (never `/id/...` — the id space has holes).

### Agent fixtures

Agent message and prompt builders live in `@reintersect/database/agentFixtures` and are shared by
the base seed and the load generators. **Every agent id must match `^[0-9a-z]{2,32}$`** —
`Cuid2Schema` gates `setMessageFeedback`, `clearMessageFeedback`, `regenerateAssistantMessage`,
`editUserMessage`, and `markConversationRead`, so a hyphen in a message id makes feedback,
regenerate, edit, and "Mark as read" throw on seeded data. `variantId` and `assertCuid2Shape`
enforce this at module load.

`prisma db seed` creates three fixture conversations through `seed/agents.ts`, so they exist on
every dev stack without running the load generators:

- `loadtestagentkitchensink` — one addressable turn per renderable variant, ids shaped
  `ltks<group><ordinal>` (`rs` reasoning, `st` searchTools, `wb` workbench, `mx` multiExecute,
  `mc` multiChoice, `cc` createConnection, `er` error, `md` markdown, `sg` segments, `um` prompt).
  Ordinals are declared explicitly, never derived from array position, so inserting a variant never
  renumbers an existing permalink. `AGENT_KITCHEN_SINK_MANIFEST` enumerates them for tests.
- `loadtestagentpendingchoice` and `loadtestagentpendingconnect` — parked on an unanswered
  client tool so `ClientToolResolver` renders from persisted history.

Three things bite when authoring agent fixtures:

- User prompts may only use `doc, paragraph, text, hardBreak, bulletList, orderedList, listItem,
  mention, emoji, customEmoji`. The `agentPrompt` preset and the static renderer both drop headings, code blocks,
  blockquotes, images, files, and every mark — `packages/tiptap/src/isomorphic/agentPromptSchema.test.ts`
  is the guard. Use `hardBreak`-joined lines for code-shaped bulk.
- `AgentErrorData.resetsAt` is **epoch seconds**, not milliseconds.
- `ongoingStreamId` on a conversation you intend to open triggers the resume ladder, and an
  `input-available` client-tool part in the **last** assistant message blocks the composer. Keep both
  out of transcripts meant for reading.

System events other than compaction never render: `conversationEvents` admits only user, assistant,
segment child (`assistantSegmentId IS NOT NULL`), and compaction events.

### Row-height distribution

`loadtest-agents.ts` draws each turn from weighted buckets in `agentFixtures/sizing.ts` using a
golden-ratio low-discrepancy sequence, so the empirical spread matches the weights even at 120
turns. The bucket sizes (`approxPx`: 150 to 4200px for an assistant turn, 72 to 1100px for a
prompt) are whole-message targets. The chat renders each assistant turn as an 8px head, segment
rows, and a footer, so no row pitch tracks them, and `itemSize` stays 96. Roughly half of all
messages are user messages, so both sides need spread.
`LOADTEST_AGENT_SHAPE` selects `measured` (default), `uniform` (the old flat profile, for A/B-ing a
virtualizer change), or `monster`. In `apps/dashboard/e2e/authenticated/virtual/agentChat.spec.ts`,
"measures every row kind at its own content height" samples the rendered `[data-vrow-key]`
wrappers while wheeling up through the transcript. It asserts that:

- each row's pitch equals its own height within 1px, so nothing but the row itself spaces rows;
- no row measures 0px;
- every turn head is exactly 8px;
- it sees more than three turn heads and footers;
- user rows show more than two distinct heights and segment rows more than four.

Those distinct-height floors are what stop the profile silently regressing to uniform.

Outside the agent transcript, load-test rows are still unusually uniform. Notification rows measure
64-72px there but 96-104px with a date separator, which a dense same-day seed rarely produces — so a
real inbox can sit well above the seeded mean. Do not treat "fine on load-test data" as proof for
anything that depends on measured row height.

## API-key settings data

Dashboard API-key screens subscribe to `queries.developer.apiKeys({})`, which reads Better Auth's
existing `apikey` table scoped by injected `userId`. Strictly decode `{ access, memberId }` from
each metadata string, filter the active member, and explicitly construct the display model. Never
spread raw synchronized rows into component props or forward their stored key/hash, permissions,
or rate-limit fields. Zero owns synchronization after create and revoke operations; do not add a
manual cache or refetch loop.

## Completion

- Confirm authorization remains in registered Zero definitions rather than client filtering.
- Confirm loading, incomplete-with-data, complete-empty, error, and success states.
- Confirm mutation rejection preserves recoverable UI state.
- Confirm no duplicate cache, client, refetch, or request state was introduced.
- Run Svelte inspection/autofix plus the narrow owning tests and typecheck.
- Use `dev-stacks` for service-backed or browser validation.
