<script lang="ts">
  import type { CircleChatPaneEventRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PaneMemoTopics } from "./paneMemoTopics.svelte";
  import type { PaneAgreement, PaneDecisionBody, PaneOpening as PaneOpeningRow } from "./paneRows";
  import type { PaneTop } from "./paneTop.svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { cn } from "@reintersect/ui/utils";
  import {
    CIRCLE_CHAT_PANE_PAGE_SIZE,
    getCircleChatPaneEventsPageQuery,
    queries,
  } from "@reintersect/zero";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ChatListSkeleton from "$lib/components/chatSurface/ChatListSkeleton.svelte";
  import { provideChatExtras } from "$lib/components/chatSurface/chatExtras.svelte";
  import AppInvocationMessages from "$lib/components/circleChat/apps/invocations/AppInvocationMessages.svelte";
  import { answeredInvocationIds } from "$lib/components/circleChat/apps/invocations/invokedBy";
  import ChatListTail from "$lib/components/circleChat/chat/ChatListTail.svelte";
  import { CHAT_TYPING_SLOT_PX } from "$lib/components/circleChat/chat/ChatTypingSlot.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { ChatRowViews } from "$lib/components/circleChat/chat/chatRowViews.svelte";
  import {
    CHAT_SCROLLER_CLASS,
    useSettledOverscan,
  } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import { ChatTail } from "$lib/components/circleChat/chat/chatTail.svelte";
  import { provideMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { messageContent } from "$lib/components/circleChat/rowContent";
  import { paneMessageRow } from "$lib/components/circleChat/rows";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import PaneEventRow from "./PaneEventRow.svelte";
  import PaneListMenu from "./PaneListMenu.svelte";
  import PaneOpening from "./PaneOpening.svelte";
  import { usePaneDecisionJump } from "./paneDecisionJumpState.svelte";
  import { paneRowEstimates } from "./paneRowEstimate";
  import { usePaneScrollGeometry } from "./paneScrollGeometry.svelte";
  import {
    comparePaneEvents,
    PANE_ITEM_SIZE,
    paneMessageEditKey,
    paneRowKey,
  } from "./paneTimeline";
  import { holdRowsBelow, PANE_SCROLL_DRIVEN, restartCollapse } from "./paneTop.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
    postId: string;
    history: ReadonlyArray<StatusHistoryItem>;
    opening: PaneOpeningRow | null;
    decision: PaneDecisionBody | null;
    agreement: PaneAgreement | null;
    knownNonEmpty: boolean;
    eventsWarm?: boolean;
    eventsReady?: boolean;
    hold?: boolean;
    ready?: boolean;
    now?: number;
    top?: Snippet;
    bar?: Snippet;
    paneTop?: PaneTop;
    topics?: PaneMemoTopics;
    onjump: (messageId: string) => void;
  }

  const {
    teamId,
    teamSlug,
    postId,
    history,
    opening,
    decision,
    agreement,
    knownNonEmpty,
    eventsWarm = true,
    eventsReady = false,
    hold = false,
    ready = true,
    now,
    top,
    bar,
    paneTop,
    topics,
    onjump,
  }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const permalink = usePermalinkHash(() => "reply");
  provideFacehashDetail("light");
  provideMessageReactions();
  const extras = provideChatExtras({ surface: interaction.surface, now: () => now });
  const overscan = useSettledOverscan(PANE_ITEM_SIZE);

  let collapseRoot = $state<HTMLDivElement | null>(null);
  let scrollElement = $state<HTMLDivElement | null>(null);
  let contentElement = $state<HTMLDivElement | null>(null);
  let controller = $state.raw<ZeroVirtualListController<CircleChatPaneEventRow>>();
  const tail = new ChatTail({
    controller: () => controller,
    invocations: () => invocations,
    rowOf: (event) => views.rowOf(event),
    agentMessageId: ({ reply }) => (reply?.authorId === CIRCLE_AGENT_ACTOR_ID ? reply.id : null),
  });
  const scroller = usePaneScrollGeometry({
    scrollElement: () => scrollElement,
    contentElement: () => contentElement,
    invocationsHeight: () => tail.invocationsHeight,
    stagedHeight: () => tail.stagedHeight,
  });

  const context = $derived({ viewerId: auth.memberId, teamSlug });
  const views = new ChatRowViews({
    entries: () => controller?.loadedRows ?? [],
    context: () => context,
    toRow: paneMessageRow,
    decorate: (row, event) => (topics === undefined ? row : topics.decorate(row, event)),
  });

  const estimates = $derived.by(() => {
    void context;

    return paneRowEstimates({
      events: controller?.loadedRows ?? [],
      messageOf: (event) => untrack(() => views.rowOf(event)),
      keyOf: paneRowKey,
      history,
      opening,
      provenStart: controller?.provenStart ?? false,
      provenEnd: controller?.provenEnd ?? false,
      listWidth: scroller.listWidth,
      hasExtras: extras.has,
    });
  });

  const estimateRowSize = (event: CircleChatPaneEventRow) =>
    tail.estimate(paneRowKey(event)) ??
    untrack(() => estimates.get(paneRowKey(event))) ??
    PANE_ITEM_SIZE;

  const covered = $derived(
    (permalink.id !== null && controller?.provenStart !== true) ||
      ((controller?.total ?? 0) > 0 && controller?.provenStart === false),
  );
  const barInset = $derived(paneTop?.barHeight ?? 0);
  const topHeight = $derived(paneTop?.topHeight ?? 0);
  const collapseStyle = $derived(
    topHeight > 0
      ? `--pane-top-height: ${topHeight}px; --pane-bar-height: ${barInset}px`
      : undefined,
  );
  const laneShown = $derived(
    PANE_SCROLL_DRIVEN && top !== undefined && collapseStyle !== undefined,
  );
  const answered = $derived(
    answeredInvocationIds(Array.map(controller?.loadedRows ?? [], ({ reply }) => reply)),
  );
  const invocations = $derived(
    Array.filter(
      extras.invocations.atEnd,
      (invocation) => invocation.postId === postId && !answered.has(invocation.id),
    ),
  );
  const landed = $derived(
    controller !== undefined &&
      (controller.loadedRows.length > 0 || controller.complete || controller.error !== undefined),
  );
  const coldSkeleton = $derived(knownNonEmpty && !landed && (hold || !(eventsWarm || eventsReady)));
  const decisionJump = usePaneDecisionJump({
    teamId: () => teamId,
    postId: () => postId,
    decision: () => decision,
    ready: () => ready,
    controller: () => controller,
  });

  const editLastOwnMessage = () => {
    const own = (controller?.loadedRows ?? []).findLast(
      (event) => event.reply?.author?.memberId === auth.memberId,
    );
    if (own?.reply === undefined) return false;

    editDrafts.start(paneMessageEditKey(own.reply.id), messageContent(own.reply.content));
    controller?.ensureVisible(paneRowKey(own));

    return true;
  };

  $effect(() =>
    interaction.bindList({
      jumpToMessage: onjump,
      revealMessage: (messageId) => controller?.navigateToKey(messageId),
      editLastOwnMessage,
    }),
  );

  $effect(() => topics?.connect({ controller: () => controller, permalink: () => permalink.id }));

  $effect(() =>
    paneTop?.connect({
      covered: () => covered,
      toTop: () => controller?.scrollToStart(),
      decisionJump: () => decisionJump.current,
    }),
  );

  $effect(() => {
    const root = collapseRoot;
    const geometry = collapseStyle;
    const mode = paneTop?.collapse;

    if (root === null || geometry === undefined || (mode === undefined && !laneShown)) return;

    untrack(() => restartCollapse(root));
  });
</script>

<div
  class="relative h-full w-full min-w-0 overflow-hidden"
  style={collapseStyle}
  style:--pane-gutter="{scroller.gutter}px"
  data-pane-collapse={paneTop?.collapse}
  data-pane-follow={collapseStyle === undefined ? undefined : ""}
  bind:this={collapseRoot}
>
  <div
    bind:this={scrollElement}
    class={cn(CHAT_SCROLLER_CLASS, "bottom-0")}
    style:mask-image={scroller.fadeMask.image}
    style:mask-size={scroller.fadeMask.size}
    style:mask-position={scroller.fadeMask.position}
    style:mask-repeat={scroller.fadeMask.repeat}
    onscroll={scroller.syncFade}
    data-circle-pane-scroll=""
  >
    <div class="@container/reply relative w-full" bind:this={contentElement}>
      {#if top}
        <div
          class="relative z-[1]"
          inert={covered}
          {@attach holdRowsBelow}
          {@attach paneTop?.measureTop}
          data-circle-pane-top=""
        >
          {@render top()}
          {#if covered}
            <div aria-hidden="true" data-virtual-edge-cover="start" class="absolute inset-0"></div>
          {/if}
        </div>
      {/if}
      {#if coldSkeleton}
        <ChatListSkeleton variant="pane" endInset={CHAT_TYPING_SLOT_PX} />
      {/if}
      {#if !hold}
        <PaneListMenu>
          {#snippet children(menuProps)}
            <div {...menuProps}>
              <ZeroVirtualList
                bind:controller
                getScrollElement={() => scrollElement}
                endInset={scroller.endInset}
                viewportInsetTop={paneTop?.pinned ? barInset : 0}
                listDir="forward"
                initialAnchor="end"
                stationaryReader
                historyKey={`circle-pane-${postId}`}
                listContextParams={{ teamId, postId }}
                getSingleQuery={({ id }) => ({
                  query: queries.circleChat.paneEvent({ teamId, postId, rowKey: id }),
                  options: { ttl: "1m" },
                })}
                toStartRow={({ id, sortPath }) => ({ id, sortPath })}
                getPageQuery={({ limit, start, dir, inclusive }) => ({
                  query: getCircleChatPaneEventsPageQuery({
                    teamId,
                    postId,
                    dir,
                    limit,
                    start,
                    inclusive,
                  }),
                  options: { ttl: "1m" },
                })}
                getRowKey={paneRowKey}
                hiddenRowKeys={topics?.heldKeys}
                compareRows={comparePaneEvents}
                permalinkID={permalink.id}
                pageSize={CIRCLE_CHAT_PANE_PAGE_SIZE}
                itemSize={PANE_ITEM_SIZE}
                overscan={overscan.current}
                {estimateRowSize}
              >
                {#snippet children(event, _index, previous, next)}
                  <PaneEventRow
                    {event}
                    {previous}
                    {next}
                    {history}
                    {opening}
                    {decision}
                    {agreement}
                    {teamId}
                    {teamSlug}
                    viewerId={auth.memberId}
                    {now}
                    {onjump}
                    messageOf={views.rowOf}
                  />
                {/snippet}

                {#snippet listSkeleton()}
                  {#if knownNonEmpty && (eventsWarm || (controller?.loadedRows.length ?? 0) > 0)}
                    <ChatListSkeleton variant="pane" endInset={CHAT_TYPING_SLOT_PX} />
                  {/if}
                {/snippet}

                {#snippet edgeIndicator()}
                  <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
                {/snippet}

                {#snippet permalinkNotFound()}
                  <p class="px-4 py-3 text-center text-[13px] text-muted-foreground">
                    {m.circle_chat_pane_permalink_missing()}
                  </p>
                {/snippet}

                {#snippet empty()}
                  {#if opening}
                    <PaneOpening {opening} />
                  {:else}
                    <p class="px-6 py-10 text-center text-[13px] text-muted-foreground">
                      {m.circle_chat_pane_empty()}
                    </p>
                  {/if}
                  <AppInvocationMessages {invocations} />
                {/snippet}

                {#snippet error(_error)}
                  <div
                    class="flex flex-col items-center gap-2 px-4 py-10 text-[13px] text-muted-foreground"
                    role="alert"
                  >
                    <CircleAlert class="size-5" aria-hidden="true" />
                    <p>{m.circle_chat_pane_events_failed()}</p>
                  </div>
                {/snippet}
              </ZeroVirtualList>
            </div>
          {/snippet}
        </PaneListMenu>
      {/if}

      <ChatListTail
        {tail}
        source={{ kind: "circle", teamId, postId }}
        bottom={scroller.endInset}
        listed={(messageId) =>
          !(topics?.heldKeys.has(messageId) ?? false) &&
          (controller?.loadedRows ?? []).some((event) => paneRowKey(event) === messageId)}
        {now}
      />
    </div>
  </div>
  {#if laneShown}
    <div
      aria-hidden="true"
      class={cn(
        "pointer-events-none absolute right-0 top-0 z-[5] border-b bg-background",
        covered ? "border-transparent" : "border-border/70",
      )}
      style:width="{scroller.laneWidth}px"
      style:height="{topHeight}px"
      data-circle-pane-lane=""
    ></div>
  {/if}
  {#if bar}
    <div class="pointer-events-none absolute inset-x-0 top-0 z-10" data-circle-pane-bar="">
      {@render bar()}
    </div>
  {/if}
</div>
