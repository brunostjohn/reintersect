<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
  import { ScrollArea, ScrollButton } from "@reintersect/ui";
  import {
    DM_MESSAGES_PAGE_SIZE,
    getDmMessagesPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";
  import MessageGroup from "$lib/components/dms/MessageGroup.svelte";
  import MessageGroupSkeleton from "$lib/components/dms/MessageGroupSkeleton.svelte";
  import {
    useZero,
    useZeroQuery,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import { useAppStartup, useAppStartupReady } from "$lib/stores/appStartup.svelte";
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

  let containerRef = $state<HTMLDivElement | null>(null);
  let controller = $state.raw<ZeroVirtualListController<Message>>();
  let awayFromBottom = $state(false);

  const isIdle = useIsIdle(5000);
  const startup = useAppStartup();
  useAppStartupReady(
    () =>
      controller?.error !== undefined ||
      controller?.navigationFailed === true ||
      (controller !== undefined &&
        !controller.openingPending &&
        !controller.navigationPending &&
        (controller.total > 0 || controller.complete)),
  );

  const markMessagesAsRead = useDebounce(async () => {
    if (isIdle.current || startup?.pending) return;

    const { client } = z.mutate(mutators.message.readMessages({ fromMemberId: id }));
    await client;
  }, 300);

  let initialUnread = $state<number | null>(null);
  $effect(() => {
    const unread = conversationQuery.current?.unreadCount;
    if (initialUnread === null && unread !== undefined) initialUnread = unread;
  });

  const stuckToBottom = () => {
    const el = containerRef;
    if (!el) return false;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 4;
  };

  const handleScroll = () => {
    const el = containerRef;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    awayFromBottom = distanceFromBottom > Math.max(50, el.clientHeight / 2);
    if (distanceFromBottom <= 4) markMessagesAsRead();
  };

  export const getLastOwnMessage = () => {
    const rows = controller?.loadedRows ?? [];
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

  const returnToBottom = () => {
    controller?.scrollToEnd();
    markMessagesAsRead();
  };

  let firstUnreadId = $state<string | null>(null);
  let firstUnreadResolved = $state(false);

  watch([() => isIdle.current, () => startup?.pending], () => {
    if (stuckToBottom() && !isIdle.current && document.hasFocus()) {
      markMessagesAsRead();
    }
  });

  const seenRows = { current: null as readonly Message[] | null };
  $effect(() => {
    const rows = controller?.loadedRows ?? null;
    if (rows === null || rows === seenRows.current) return;
    seenRows.current = rows;
    if (rows.length === 0) return;

    const lastMessageFromSelf = rows[rows.length - 1]?.toMemberId === id;
    if (lastMessageFromSelf) {
      firstUnreadId = null;
    }
    if (stuckToBottom() && document.hasFocus()) {
      markMessagesAsRead();
    }
  });

  $effect(() => {
    if (firstUnreadResolved || permalink.id !== null) return;
    const unread = initialUnread;
    const rows = controller?.loadedRows ?? [];
    if (unread === null || rows.length === 0) return;
    if (rows.length < unread && controller?.complete !== true) return;

    firstUnreadResolved = true;
    if (unread === 0) return;

    const index = Math.max(0, rows.length - unread);
    const row = rows[index];
    if (row === undefined || row.fromMemberId !== id) return;

    firstUnreadId = row.id;
    untrack(() => controller?.ensureVisible(row.id));
  });
</script>

<ScrollArea.PrimitiveRoot type="auto" class="relative h-full w-full min-w-0 overflow-hidden">
  <ScrollArea.Viewport
    data-testid="dm-message-scroll"
    class="h-full w-full scroll-pb-16 overscroll-contain [mask-image:linear-gradient(to_bottom,black_calc(100%_-_1.5rem),transparent)] [&>[data-scroll-area-content]]:flex [&>[data-scroll-area-content]]:flex-col"
    bind:ref={containerRef}
    onscroll={handleScroll}
  >
    <div class="flex-grow"></div>
    <ZeroVirtualList
      bind:controller
      getScrollElement={() => containerRef ?? null}
      endInset={64}
      listDir="forward"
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
      getRowKey={(message) => message.id}
      permalinkID={permalink.id}
      initialAnchor="end"
      stationaryReader
      pageSize={DM_MESSAGES_PAGE_SIZE}
      itemSize={96}
    >
      {#snippet children(message, _index, olderMessage, newerMessage)}
        <MessageGroup
          {message}
          {createReaction}
          {removeReaction}
          {olderMessage}
          {newerMessage}
          isListStart={olderMessage === undefined}
          isFirstNewMessage={message.id === firstUnreadId}
        />
      {/snippet}

      {#snippet listSkeleton()}
        <div class="flex flex-col gap-4">
          {#each Array(3) as _, i (i)}
            <MessageGroupSkeleton />
          {/each}
        </div>
      {/snippet}

      {#snippet edgeIndicator()}
        <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
      {/snippet}

      {#snippet permalinkNotFound()}
        <div class="flex h-[400px] flex-col items-center justify-center gap-2">
          <p class="max-w-sm text-center text-muted-foreground">
            {m.dms_permalink_not_found()}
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
              {m.dms_empty({ name })}
            </p>
          </div>
        </div>
      {/snippet}
      {#snippet error(_error)}
        <div class="flex h-[400px] flex-col items-center justify-center gap-2">
          <CircleAlert class="size-10 text-muted-foreground" />
          <p class="max-w-sm text-center text-muted-foreground">
            {m.dms_load_failed()}
          </p>
        </div>
      {/snippet}
    </ZeroVirtualList>
    <div class="pointer-events-none sticky bottom-0 z-10 h-0 shrink-0">
      <div class="absolute inset-x-0 bottom-16 flex justify-center">
        <ScrollButton
          {awayFromBottom}
          onclick={returnToBottom}
          class="pointer-events-auto border-opacity-75 bg-opacity-50 shadow-sm backdrop-blur-xl backdrop-saturate-150 dark:backdrop-brightness-50"
        />
      </div>
    </div>
  </ScrollArea.Viewport>
  <ScrollArea.Scrollbar orientation="vertical" class="h-[calc(100%_-_1.5rem)]" />
</ScrollArea.PrimitiveRoot>
