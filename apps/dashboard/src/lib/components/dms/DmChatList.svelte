<script module lang="ts">
  import type { ConversationMark } from "$lib/components/circleChat/chat/chatGrouping";

  const NO_MARKS: ReadonlyMap<string, ConversationMark> = new Map();

  const SELECTING_CLASS = "select-none [&_[data-chat-actions]]:hidden";
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { formatMessagePermalinkHash } from "@reintersect/effect/schema";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { ScrollButton } from "@reintersect/ui";
  import { DM_MESSAGES_PAGE_SIZE, getDmMessagesPageQuery, queries } from "@reintersect/zero";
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
  import ChatListMenu from "$lib/components/circleChat/chat/ChatListMenu.svelte";
  import ChatTypingSlot, {
    CHAT_TYPING_SLOT_PX,
  } from "$lib/components/circleChat/chat/ChatTypingSlot.svelte";
  import CircleChatEntry from "$lib/components/circleChat/chat/CircleChatEntry.svelte";
  import {
    CIRCLE_CHAT_ITEM_SIZE,
    JUMP_BUTTON_CLASS,
  } from "$lib/components/circleChat/chat/CircleChatList.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { chatRowEstimates } from "$lib/components/circleChat/chat/chatRowEstimate";
  import { ChatRowViews } from "$lib/components/circleChat/chat/chatRowViews.svelte";
  import {
    CHAT_LOOKAHEAD_VIEWPORTS,
    CHAT_SCROLLER_CLASS,
    chatFadeMaskStyle,
    chatListEndInset,
    isChatAwayFromLatest,
    useSettledOverscan,
  } from "$lib/components/circleChat/chat/chatScroller.svelte";
  import { provideMessageReactions } from "$lib/components/circleChat/chat/messageReactions.svelte";
  import { messageContent } from "$lib/components/circleChat/rowContent";
  import { useDmMoveFlow } from "$lib/components/dms/move/moveFlow.svelte";
  import { provideDmMoveRequests } from "$lib/components/dms/move/moveRequestLookup.svelte";
  import { isMovableDmMessage } from "$lib/components/dms/move/moveSelection";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import { dmChatRow } from "./chatRows";
  import { useDmReadState } from "./dmReadState.svelte";

  type DmRow = QueryResultType<typeof queries.people.messagesPaginated>[number];

  interface Props {
    partnerId: string;
    partnerName: string;
    endInset?: number;
    fadeInset?: number | null;
    fadeBand?: number;
    now?: number;
    jumpButton?: boolean;
  }

  const {
    partnerId,
    partnerName,
    endInset = 0,
    fadeInset = null,
    fadeBand = 40,
    now,
    jumpButton = true,
  }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const permalink = usePermalinkHash(() => "message");
  const move = useDmMoveFlow();
  provideFacehashDetail("light");
  provideMessageReactions();
  provideDmMoveRequests(() => partnerId);
  const extras = provideChatExtras({ surface: interaction.surface, now: () => now });
  const overscan = useSettledOverscan(CIRCLE_CHAT_ITEM_SIZE);

  let scrollElement = $state<HTMLDivElement | null>(null);
  let controller = $state.raw<ZeroVirtualListController<DmRow>>();
  let awayFromBottom = $state(false);
  let fadeReach = $state(0);
  const invocationHeights = new AppInvocationRowHeights();
  const unreadLanding = { done: false };

  const rowKey = (message: DmRow) => message.id;

  const context = $derived({ viewerId: auth.memberId });
  const coverInset = $derived(fadeInset ?? 0);
  const fadeMask = $derived(fadeInset === null ? undefined : chatFadeMaskStyle(fadeReach));
  const loadedRows = $derived(controller?.loadedRows ?? []);
  const views = new ChatRowViews({
    entries: () => loadedRows,
    context: () => context,
    toRow: dmChatRow,
  });
  const typingShown = $derived(
    loadedRows.length > 0 && controller?.provenEnd === true && !controller.openingPending,
  );
  const answered = $derived(answeredInvocationIds(loadedRows));
  const invocations = $derived(
    Array.filter(extras.invocations.atEnd, ({ id }) => !answered.has(id)),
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
      Array.findLast(loadedRows, ({ kind }) => kind === "agent"),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  );

  const read = useDmReadState({
    partnerId: () => partnerId,
    rows: () => loadedRows,
    complete: () => controller?.complete === true,
    permalinked: () => permalink.id !== null,
  });

  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      controller?.navigationFailed === true ||
      (controller !== undefined &&
        !controller.openingPending &&
        !controller.navigationPending &&
        (controller.total > 0 || controller.complete)),
    "dm.messages",
  );

  const neighbourView = (message: DmRow | null | undefined) =>
    message === null || message === undefined ? message : views.rowOf(message);

  const estimates = $derived.by(() => {
    void context;

    return chatRowEstimates({
      entries: loadedRows,
      viewOf: (message) => untrack(() => views.rowOf(message)),
      keyOf: rowKey,
      marks: NO_MARKS,
      structure: "inline",
      firstUnreadKey: read.firstUnreadKey,
      provenStart: controller?.provenStart ?? false,
      hasExtras: extras.has,
    });
  });

  const estimateRowSize = (message: DmRow) =>
    untrack(() => estimates.get(rowKey(message))) ?? CIRCLE_CHAT_ITEM_SIZE;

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

  export const keepLatestVisible = () => {
    if (scrollElement === null || !controller?.provenEnd || controller.openingPending) return;
    if (distanceFromBottom(scrollElement) > 4) return;

    controller.scrollToEnd();
  };

  export const returnToLatest = () => {
    if (controller?.provenEnd) controller.scrollToEnd();
    else controller?.navigateToEnd();

    read.markLatestRead();
  };

  export const scrollByWheel = (event: WheelEvent) => {
    scrollElement?.scrollBy({ top: event.deltaY, left: event.deltaX });
  };

  const jumpToMessage = (messageId: string) => {
    const hash = formatMessagePermalinkHash(messageId);

    if (page.url.hash === hash) {
      controller?.navigateToKey(messageId);
      return;
    }

    void goto(hash, { noScroll: true, keepFocus: true });
  };

  const editLastOwnMessage = () => {
    const own = loadedRows.findLast(
      (message) => message.fromMemberId === auth.memberId && message.kind === "message",
    );
    if (own === undefined) return false;

    editDrafts.start(interaction.surface.editKey(own.id), messageContent(own.content));
    controller?.ensureVisible(own.id);

    return true;
  };

  const revealMessage = (messageId: string) => controller?.navigateToKey(messageId);

  const selecting = $derived(move?.active === true);

  $effect(() =>
    move?.bindSource(() =>
      Array.map(loadedRows, (message) => ({
        id: rowKey(message),
        movable: isMovableDmMessage(message),
        view: views.rowOf(message),
      })),
    ),
  );

  $effect(() =>
    interaction.bindList({
      jumpToMessage,
      revealMessage,
      editLastOwnMessage,
      rowOrder: () =>
        Array.map(loadedRows, (message) => ({ key: rowKey(message), conversationId: null })),
    }),
  );

  $effect(() => {
    const key = read.firstUnreadKey;
    if (unreadLanding.done || key === null || permalink.id !== null) return;

    unreadLanding.done = true;
    untrack(() => controller?.ensureVisible(key));
  });

  watch([() => read.idle, () => read.startupPending, () => loadedRows], () => {
    if (scrollElement === null) return;

    const distance = syncEdges(scrollElement);
    if (distance <= 4 && document.hasFocus()) read.markLatestRead();
  });
</script>

<svelte:window onkeydown={interaction.dismissOnEscape} />

<div class="relative h-full w-full min-w-0 overflow-hidden">
  <div
    bind:this={scrollElement}
    data-testid="dm-message-scroll"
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
        <div
          {...menuProps}
          class={["relative mx-auto w-full max-w-3xl", selecting && SELECTING_CLASS]}
          onclickcapture={selecting ? move?.pickFromClick : undefined}
          onkeydowncapture={selecting ? move?.pickFromKey : undefined}
          data-dm-selecting={selecting ? "" : undefined}
        >
          <ZeroVirtualList
            bind:controller
            getScrollElement={() => scrollElement}
            endInset={listEndInset}
            listDir="forward"
            initialAnchor="end"
            stationaryReader
            historyKey={`dm-chat-${partnerId}`}
            listContextParams={{ personId: partnerId }}
            getSingleQuery={({ id }) => ({
              query: queries.people.oneSingularMessage({ id, personId: partnerId }),
              options: { ttl: "1m" },
            })}
            toStartRow={(message) => ({ id: message.id, createdAt: message.createdAt })}
            getPageQuery={({ limit, start, dir }) => ({
              query: getDmMessagesPageQuery({ personId: partnerId, limit, start, dir }),
              options: { ttl: "1m" },
            })}
            getRowKey={rowKey}
            permalinkID={permalink.id}
            pageSize={DM_MESSAGES_PAGE_SIZE}
            itemSize={CIRCLE_CHAT_ITEM_SIZE}
            overscan={overscan.current}
            lookaheadViewports={CHAT_LOOKAHEAD_VIEWPORTS}
            {estimateRowSize}
          >
            {#snippet children(message, _index, previousMessage)}
              {@const row = views.rowOf(message)}
              {@const previous = neighbourView(previousMessage)}

              <CircleChatEntry
                {row}
                {previous}
                mark="none"
                firstUnread={rowKey(message) === read.firstUnreadKey}
                {now}
              />
            {/snippet}

            {#snippet listSkeleton()}
              <ChatListSkeleton variant="dm" endInset={listEndInset} />
            {/snippet}

            {#snippet edgeIndicator()}
              <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
            {/snippet}

            {#snippet permalinkNotFound()}
              <p class="px-4 py-3 text-center text-[13px] text-muted-foreground">
                {m.dms_permalink_not_found()}
              </p>
            {/snippet}

            {#snippet empty()}
              <p class="px-4 py-10 text-center text-[13px] text-pretty text-muted-foreground">
                {partnerName
                  ? m.dms_chat_empty({ name: partnerName })
                  : m.dms_chat_empty_unnamed()}
              </p>
            {/snippet}

            {#snippet error(_error)}
              <div
                class="flex flex-col items-center gap-2 px-4 py-10 text-[13px] text-muted-foreground"
              >
                <CircleAlert class="size-5" aria-hidden="true" />
                <p>{m.dms_load_failed()}</p>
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
