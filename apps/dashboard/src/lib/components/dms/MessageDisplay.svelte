<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Sticker from "@lucide/svelte/icons/sticker";
  import {
    DM_MESSAGES_PAGE_SIZE,
    getDmMessageCursorsPageQuery,
    getDmMessagesPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { interpolateTimeStartRow, type TimeStartRow } from "@reintersect/zero/helpers";
  import { useDebounce, watch } from "runed";
  import MessageGroup from "$lib/components/dms/MessageGroup.svelte";
  import MessageGroupSkeleton from "$lib/components/dms/MessageGroupSkeleton.svelte";
  import {
    useStickToBottom,
    useZero,
    useZeroQuery,
    ZeroVirtualizer,
    type ZeroVirtualizerStore,
  } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useIsIdle } from "$lib/stores/idle.svelte";

  type Message = NonNullable<QueryResultType<typeof queries.people.oneSingularMessage>>;

  interface Props {
    id: string;
    name: string;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
  }

  const { id, name, createReaction, removeReaction }: Props = $props();

  const z = useZero();
  const permalink = usePermalinkHash(() => "message");

  const conversationQuery = useZeroQuery(() => queries.people.conversation({ fromMemberId: id }));

  let containerRef = $state<HTMLDivElement | undefined>();
  let virtualizer = $state.raw<ZeroVirtualizerStore<unknown, Message, TimeStartRow>>();

  const isIdle = useIsIdle(5000);

  const markMessagesAsRead = useDebounce(async () => {
    if (isIdle.current) return;

    const { client } = z.mutate(mutators.message.readMessages({ fromMemberId: id }));
    await client;
  }, 300);

  const estimateRowIndex = (message: NonNullable<Message>) => {
    const conversation = conversationQuery.current;
    if (!conversation) return null;
    const span = Date.now() - conversation.createdAt;
    if (span <= 0 || conversation.messageCount <= 0) return null;
    return Math.round(
      (conversation.messageCount * (message.createdAt - conversation.createdAt)) / span,
    );
  };

  const estimateStartRowAt = (index: number) => {
    const items = virtualizer?.items ?? [];
    const shallowest = items.find((item) => item.row !== undefined);
    const deepest = items.findLast((item) => item.row !== undefined);
    const count = conversationQuery.current?.messageCount;
    if (
      shallowest?.row === undefined ||
      deepest?.row === undefined ||
      deepest.index <= shallowest.index ||
      count === undefined
    ) {
      return null;
    }

    const oldestMs = shallowest.row.createdAt;
    const newestMs = deepest.row.createdAt;
    const perRowMs = Math.max(1, (newestMs - oldestMs) / (deepest.index - shallowest.index));
    const firstRowMs = oldestMs - shallowest.index * perRowMs;
    return interpolateTimeStartRow({
      index,
      count,
      firstRowMs,
      lastRowMs: Math.min(Date.now(), firstRowMs + perRowMs * count),
    });
  };

  useStickToBottom(
    () => virtualizer,
    () => ({ slack: 80 }),
  );

  const stuckToBottom = () => {
    const el = containerRef;
    if (!el) return false;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 4;
  };

  const handleScroll = () => {
    if (stuckToBottom()) {
      markMessagesAsRead();
    }
  };

  export const getLastOwnMessage = () => {
    const rows = virtualizer?.loadedRows ?? [];
    for (let index = rows.length - 1; index >= 0; index--) {
      const row = rows[index];
      if (row?.toMemberId === id) return row;
    }
    return undefined;
  };

  export const scrollToBottom = () => {
    const el = containerRef;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    markMessagesAsRead();
  };

  let firstNewMessageIndex = $state<number | null>(null);
  let scrolledToFirstNewMessage = $state(false);

  watch(
    () => isIdle.current,
    () => {
      if (stuckToBottom() && !isIdle.current && document.hasFocus()) {
        markMessagesAsRead();
      }
    },
  );

  let seenRowCount = $state(0);
  $effect(() => {
    const rows = virtualizer?.loadedRows ?? [];
    if (rows.length === seenRowCount) return;
    seenRowCount = rows.length;
    if (rows.length === 0) return;

    const lastMessageFromSelf = rows[rows.length - 1]?.toMemberId === id;
    if (lastMessageFromSelf) {
      firstNewMessageIndex = null;
    }
    if (stuckToBottom() && document.hasFocus()) {
      markMessagesAsRead();
    }
  });

  watch(
    () => [virtualizer?.estimatedTotal, conversationQuery.current, virtualizer?.complete],
    () => {
      const total = virtualizer?.estimatedTotal ?? 0;
      const unread = conversationQuery.current?.unreadCount ?? 0;
      if (permalink.id !== null) return;
      if (scrolledToFirstNewMessage) return;
      if (!(total > 0 && conversationQuery.current && virtualizer?.complete)) return;
      if (unread === 0) {
        firstNewMessageIndex = null;
        scrolledToFirstNewMessage = true;
        return;
      }

      firstNewMessageIndex = total - unread;
      scrolledToFirstNewMessage = true;

      const el = containerRef;
      const target = el?.querySelector(`[data-vrow-index="${firstNewMessageIndex}"]`);
      if (el && target) {
        const rect = target.getBoundingClientRect();
        const host = el.getBoundingClientRect();
        el.scrollTop += rect.top - host.top - el.clientHeight / 2;
      }
    },
  );
</script>

<div class="relative h-full w-full min-w-0">
  <div
    class="z-0 flex h-full max-h-full min-h-full w-full max-w-full flex-1 flex-col overflow-y-auto overflow-x-hidden overscroll-contain"
    bind:this={containerRef}
    onscroll={handleScroll}
  >
    <div class="flex-grow"></div>
    {#if containerRef !== undefined && conversationQuery.details?.type === "complete"}
      <ZeroVirtualizer
        bind:virtualizer
        getScrollElement={() => containerRef ?? null}
        listDir="forward"
        anchoring="manual"
        {estimateStartRowAt}
        {estimateRowIndex}
        listContextParams={{ personId: id }}
        getSingleQuery={({ id: messageId }) => ({
          query: queries.people.oneSingularMessage({ id: messageId, personId: id }),
          options: { ttl: "1m" },
        })}
        toStartRow={(message) => ({ id: message.id, createdAt: message.createdAt })}
        getPageQuery={({ limit, start, dir }) => ({
          query: getDmMessagesPageQuery({ personId: id, limit, start, dir }),
          options: { ttl: "1m" },
        })}
        getCursorPageQuery={({ limit, start, dir }) => ({
          query: getDmMessageCursorsPageQuery({ personId: id, limit, start, dir }),
          options: { ttl: "1m" },
        })}
        getRowKey={(message) => message.id}
        permalinkID={permalink.id}
        initialAnchor="end"
        count={conversationQuery.current?.messageCount || undefined}
        minPageSize={DM_MESSAGES_PAGE_SIZE}
        itemSize={140}
        class="spacer-tiles-dm"
      >
        {#snippet children(message, index, olderMessage, newerMessage)}
          <MessageGroup
            {message}
            {createReaction}
            {removeReaction}
            {olderMessage}
            {newerMessage}
            isListStart={index === 0}
            isFirstNewMessage={index === firstNewMessageIndex && message.fromMemberId === id}
          />
        {/snippet}

        {#snippet placeholder()}
          <MessageGroupSkeleton />
        {/snippet}

        {#snippet skeleton()}
          <div class="flex flex-col gap-4">
            {#each Array(3) as _, i (i)}
              <MessageGroupSkeleton />
            {/each}
          </div>
        {/snippet}

        {#snippet permalinkNotFound()}
          <div class="flex h-[400px] flex-col items-center justify-center gap-2">
            <p class="max-w-sm text-center text-muted-foreground">
              The linked message is no longer available.
            </p>
          </div>
        {/snippet}

        {#snippet empty()}
          <div
            class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden"
          >
            <div class="flex h-[400px] flex-col items-center justify-center gap-2">
              <Sticker class="size-10 text-muted-foreground" />
              <p class="max-w-sm text-center text-muted-foreground">
                This is the start of your conversation with {name}. Why not send them a message?
              </p>
            </div>
          </div>
        {/snippet}
        {#snippet error(_error)}
          <div class="flex h-[400px] flex-col items-center justify-center gap-2">
            <CircleAlert class="size-10 text-muted-foreground" />
            <p class="max-w-sm text-center text-muted-foreground">
              There was an error loading messages.
            </p>
          </div>
        {/snippet}
      </ZeroVirtualizer>
    {:else}
      <div class="flex flex-col gap-4">
        {#each Array(3) as _, i (i)}
          <MessageGroupSkeleton />
        {/each}
      </div>
    {/if}
  </div>
</div>
