<script module lang="ts">
  export const CIRCLE_CHAT_ITEM_SIZE = 51;

  export const JUMP_BUTTON_CLASS =
    "border-opacity-75 bg-opacity-50 shadow-sm backdrop-blur-xl backdrop-saturate-150 dark:backdrop-brightness-50";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatRow } from "$lib/components/circleChat/types";
  import type { StreamMarkItem } from "./chatGrouping";
  import type { ChatStructure } from "./chatStructure";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    CIRCLE_AGENT_ACTOR_ID,
    formatChatMessagePermalinkHash,
  } from "@reintersect/effect/schema";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { ScrollButton } from "@reintersect/ui";
  import {
    CIRCLE_CHAT_PAGE_SIZE,
    type CircleChatStreamRow,
    getCircleChatStreamPageQuery,
    queries,
  } from "@reintersect/zero";
  import { Array, Option, pipe } from "effect";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ChatListSkeleton from "$lib/components/chatSurface/ChatListSkeleton.svelte";
  import { provideChatExtras } from "$lib/components/chatSurface/chatExtras.svelte";
  import AppInvocationMessages from "$lib/components/circleChat/apps/invocations/AppInvocationMessages.svelte";
  import { AppInvocationRowHeights } from "$lib/components/circleChat/apps/invocations/appInvocationRowHeights.svelte";
  import { answeredInvocationIds } from "$lib/components/circleChat/apps/invocations/invokedBy";
  import ChatSelectionHost from "$lib/components/circleChat/quotes/ChatSelectionHost.svelte";
  import { messageContent } from "$lib/components/circleChat/rowContent";
  import { streamRow } from "$lib/components/circleChat/rows";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import ChatListMenu from "./ChatListMenu.svelte";
  import ChatTypingSlot, { CHAT_TYPING_SLOT_PX } from "./ChatTypingSlot.svelte";
  import CircleChatEntry from "./CircleChatEntry.svelte";
  import { conversationMarks } from "./chatGrouping";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import { useChatReadState } from "./chatReadState.svelte";
  import { chatRowEstimates } from "./chatRowEstimate";
  import { ChatRowViews } from "./chatRowViews.svelte";
  import {
    CHAT_LOOKAHEAD_VIEWPORTS,
    CHAT_SCROLLER_CLASS,
    chatFadeMaskStyle,
    chatListEndInset,
    isChatAwayFromLatest,
    useSettledOverscan,
  } from "./chatScroller.svelte";
  import { conversationRails, NO_RAIL } from "./chatStructure";
  import { provideMessageReactions } from "./messageReactions.svelte";

  interface Props {
    teamId: string;
    teamSlug: string;
    endInset?: number;
    fadeInset?: number | null;
    fadeBand?: number;
    now?: number;
    structure?: ChatStructure;
    chipStatus?: boolean;
    annotate?: Snippet<[ChatRow]>;
    jumpButton?: boolean;
  }

  const {
    teamId,
    teamSlug,
    endInset = 0,
    fadeInset = null,
    fadeBand = 40,
    now,
    structure = "inline",
    chipStatus = true,
    annotate,
    jumpButton = true,
  }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const permalink = usePermalinkHash(() => "chatMessage");
  provideFacehashDetail("light");
  provideMessageReactions();
  const extras = provideChatExtras({ surface: interaction.surface, now: () => now });
  const overscan = useSettledOverscan(CIRCLE_CHAT_ITEM_SIZE);

  let scrollElement = $state<HTMLDivElement | null>(null);
  let controller = $state.raw<ZeroVirtualListController<CircleChatStreamRow>>();
  let awayFromBottom = $state(false);
  let fadeReach = $state(0);
  const invocationHeights = new AppInvocationRowHeights();
  const unreadLanding = { done: false };

  const rowKey = (entry: CircleChatStreamRow) => entry.messageId ?? entry.id;

  const markItem = (entry: CircleChatStreamRow): StreamMarkItem => {
    const card = entry.message?.post?.card;

    return {
      key: rowKey(entry),
      kind: entry.kind === "conversation" ? "anchor" : entry.kind,
      conversationId: entry.message?.postId ?? entry.postId ?? entry.call?.postId ?? null,
      createdAt: entry.createdAt,
      startsConversation:
        entry.message !== undefined &&
        card !== undefined &&
        entry.message.createdAt <= card.createdAt,
    };
  };

  const context = $derived({ viewerId: auth.memberId, teamSlug });
  const coverInset = $derived(fadeInset ?? 0);
  const fadeMask = $derived(fadeInset === null ? undefined : chatFadeMaskStyle(fadeReach));
  const loadedRows = $derived(controller?.loadedRows ?? []);
  const views = new ChatRowViews({
    entries: () => loadedRows,
    context: () => context,
    toRow: streamRow,
  });
  const markItems = $derived(Array.map(loadedRows, markItem));
  const marks = $derived(
    conversationMarks({ items: markItems, provenStart: controller?.provenStart ?? false }),
  );
  const rails = $derived(structure === "rail" ? conversationRails(markItems) : null);
  const typingShown = $derived(
    loadedRows.length > 0 && controller?.provenEnd === true && !controller.openingPending,
  );
  const answered = $derived(answeredInvocationIds(Array.map(loadedRows, ({ message }) => message)));
  const invocations = $derived(
    Array.filter(
      extras.invocations.atEnd,
      ({ id, kind, postId }) => (postId == null || kind === "MessageAction") && !answered.has(id),
    ),
  );
  const invocationsHeight = $derived(typingShown ? invocationHeights.total(invocations) : 0);
  const listEndInset = $derived(
    chatListEndInset({
      endInset,
      fadeInset,
      typingSlot: CHAT_TYPING_SLOT_PX + invocationsHeight,
    }),
  );
  const latestAgentMessageId = $derived(
    pipe(
      Array.findLast(loadedRows, ({ message }) => message?.authorId === CIRCLE_AGENT_ACTOR_ID),
      Option.flatMap(({ message }) => Option.fromNullable(message?.id)),
      Option.getOrNull,
    ),
  );

  const read = useChatReadState({ teamId: () => teamId, rows: () => loadedRows, keyOf: rowKey });

  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      controller?.navigationFailed === true ||
      (controller !== undefined &&
        !controller.openingPending &&
        !controller.navigationPending &&
        (controller.total > 0 || controller.complete)),
    "circleChat.chat",
  );

  const neighbourView = (entry: CircleChatStreamRow | null | undefined) =>
    entry === null || entry === undefined ? entry : views.rowOf(entry);

  const estimates = $derived.by(() => {
    void context;

    return chatRowEstimates({
      entries: loadedRows,
      viewOf: (entry) => untrack(() => views.rowOf(entry)),
      keyOf: rowKey,
      marks,
      structure,
      firstUnreadKey: read.firstUnreadKey,
      provenStart: controller?.provenStart ?? false,
      hasExtras: extras.has,
    });
  });

  const estimateRowSize = (entry: CircleChatStreamRow) =>
    untrack(() => estimates.get(rowKey(entry))) ?? CIRCLE_CHAT_ITEM_SIZE;

  const distanceFromBottom = (element: HTMLElement) =>
    element.scrollHeight - element.scrollTop - element.clientHeight;

  const syncEdges = (element: HTMLElement) => {
    const distance = distanceFromBottom(element);
    awayFromBottom = distance > Math.max(50, element.clientHeight / 2);
    fadeReach = Math.min(fadeBand, Math.max(0, Math.round(distance)));

    return distance;
  };

  const handleScroll = () => {
    if (scrollElement === null) return;
    if (syncEdges(scrollElement) <= 4) read.markLatestRead();
  };

  export const isAwayFromLatest = () => isChatAwayFromLatest({ awayFromBottom, controller });

  export const returnToLatest = () => {
    controller?.navigateToEnd();
    read.markLatestRead();
  };

  const jumpToMessage = (messageId: string) => {
    const hash = formatChatMessagePermalinkHash(messageId);

    if (page.url.hash === hash) {
      controller?.navigateToKey(messageId);
      return;
    }

    void goto(hash, { noScroll: true, keepFocus: true });
  };

  const editLastOwnMessage = () => {
    const own = loadedRows.findLast((entry) => entry.message?.author?.memberId === auth.memberId);
    if (own?.message === undefined) return false;

    editDrafts.start(
      interaction.surface.editKey(own.message.id),
      messageContent(own.message.content),
    );
    controller?.ensureVisible(own.message.id);

    return true;
  };

  const revealMessage = (messageId: string) => controller?.navigateToKey(messageId);

  $effect(() =>
    interaction.bindList({
      jumpToMessage,
      revealMessage,
      editLastOwnMessage,
      rowOrder: () => markItems,
    }),
  );

  $effect(() => {
    const key = read.firstUnreadKey;
    if (unreadLanding.done || key === null || permalink.id !== null) return;

    unreadLanding.done = true;
    untrack(() => controller?.ensureVisible(key));
  });

  const edgeRead = { frame: 0 };

  const syncEdgesAfterPaint = () => {
    cancelAnimationFrame(edgeRead.frame);
    edgeRead.frame = requestAnimationFrame(() => {
      edgeRead.frame = requestAnimationFrame(() => {
        if (scrollElement === null) return;

        const distance = syncEdges(scrollElement);
        if (distance <= 4 && document.hasFocus()) read.markLatestRead();
      });
    });
  };

  watch([() => read.idle, () => read.startupPending, () => loadedRows], syncEdgesAfterPaint);

  $effect(() => () => cancelAnimationFrame(edgeRead.frame));
</script>

<svelte:window onkeydown={interaction.dismissOnEscape} />

<ChatSelectionHost>
  <div class="relative h-full w-full min-w-0 overflow-hidden">
    <div
      bind:this={scrollElement}
      data-testid="circle-chat-scroll"
      class={CHAT_SCROLLER_CLASS}
      style:mask-image={fadeMask?.image}
      style:mask-size={fadeMask?.size}
      style:mask-position={fadeMask?.position}
      style:mask-repeat={fadeMask?.repeat}
      style:bottom="{coverInset}px"
      onscroll={handleScroll}
    >
      <div class="flex-grow"></div>
      <ChatListMenu>
        {#snippet children(menuProps)}
          <div {...menuProps} class="relative mx-auto w-full max-w-3xl">
            <ZeroVirtualList
              bind:controller
              getScrollElement={() => scrollElement}
              endInset={listEndInset}
              listDir="forward"
              initialAnchor="end"
              stationaryReader
              historyKey={`circle-chat-${teamSlug}`}
              listContextParams={{ teamId }}
              getSingleQuery={({ id }) => ({
                query: queries.circleChat.streamEntry({ teamId, key: id }),
                options: { ttl: "1m" },
              })}
              toStartRow={(entry) => ({ id: entry.id })}
              getPageQuery={({ limit, start, dir, inclusive }) => ({
                query: getCircleChatStreamPageQuery({ teamId, dir, limit, start, inclusive }),
                options: { ttl: "1m" },
              })}
              getRowKey={rowKey}
              permalinkID={permalink.id}
              pageSize={CIRCLE_CHAT_PAGE_SIZE}
              itemSize={CIRCLE_CHAT_ITEM_SIZE}
              overscan={overscan.current}
              lookaheadViewports={CHAT_LOOKAHEAD_VIEWPORTS}
              {estimateRowSize}
            >
              {#snippet children(entry, _index, previousEntry)}
                {@const row = views.rowOf(entry)}
                {@const previous = neighbourView(previousEntry)}

                <CircleChatEntry
                  {row}
                  {previous}
                  mark={marks.get(rowKey(entry)) ?? "none"}
                  firstUnread={rowKey(entry) === read.firstUnreadKey}
                  {now}
                  {structure}
                  {chipStatus}
                  rail={rails?.get(rowKey(entry)) ?? NO_RAIL}
                  {annotate}
                />
              {/snippet}

              {#snippet listSkeleton()}
                <ChatListSkeleton variant="circle" endInset={listEndInset} />
              {/snippet}

              {#snippet edgeIndicator()}
                <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
              {/snippet}

              {#snippet permalinkNotFound()}
                <p class="px-4 py-3 text-center text-[13px] text-muted-foreground">
                  {m.circle_chat_stream_permalink_missing()}
                </p>
              {/snippet}

              {#snippet empty()}
                <p class="px-4 py-10 text-center text-[13px] text-muted-foreground">
                  {m.circle_chat_stream_empty()}
                </p>
              {/snippet}

              {#snippet error(_error)}
                <div
                  class="flex flex-col items-center gap-2 px-4 py-10 text-[13px] text-muted-foreground"
                >
                  <CircleAlert class="size-5" aria-hidden="true" />
                  <p>{m.circle_chat_stream_load_failed()}</p>
                </div>
              {/snippet}
            </ZeroVirtualList>

            <div class="absolute inset-x-0" style:bottom="{listEndInset - invocationsHeight}px">
              {#if typingShown}
                <AppInvocationMessages {invocations} heights={invocationHeights} inline />
              {/if}
            </div>

            <div
              class="absolute inset-x-0"
              style:bottom="{listEndInset - CHAT_TYPING_SLOT_PX - invocationsHeight}px"
            >
              <ChatTypingSlot shown={typingShown} {latestAgentMessageId} />
            </div>
          </div>
        {/snippet}
      </ChatListMenu>

      {#if jumpButton}
        <div class="pointer-events-none sticky bottom-0 z-10 h-0 shrink-0">
          <div
            class="absolute inset-x-0 flex justify-center"
            style:bottom="{endInset - coverInset + 16}px"
          >
            <span class={isAwayFromLatest() ? "pointer-events-auto" : undefined}>
              <ScrollButton
                awayFromBottom={isAwayFromLatest()}
                onclick={returnToLatest}
                class={JUMP_BUTTON_CLASS}
              />
            </span>
          </div>
        </div>
      {/if}
    </div>
  </div>
</ChatSelectionHost>
