<script lang="ts">
  /// TODO VIRTUALIZER HELL
  /// https://stackblitz.com/edit/vitejs-vite-e28dau?file=src%2FVirtualList.tsx

  import type { VirtualizerHandle } from "virtua/svelte";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Sticker from "@lucide/svelte/icons/sticker";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { IsIdle, useDebounce, watch } from "runed";
  import { onMount } from "svelte";
  import MessageGroup from "$lib/components/dms/MessageGroup.svelte";
  import MessageGroupSkeleton from "$lib/components/dms/MessageGroupSkeleton.svelte";
  import {
    useZero,
    useZeroQuery,
    ZeroVirtualizer,
    type ZeroVirtualizerRef,
  } from "$lib/components/zero";

  interface Props {
    id: string;
    name: string;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
  }

  const { id, name, createReaction, removeReaction }: Props = $props();
  const z = useZero();

  const conversationQuery = useZeroQuery(() => queries.people.conversation({ fromMemberId: id }));

  let containerRef = $state<HTMLDivElement | undefined>();
  let list = $state<VirtualizerHandle | undefined>();

  onMount(() => {
    if (!containerRef) return;

    window.dispatchEvent(
      new CustomEvent("reintersect:mobile-scroll-source", { detail: containerRef }),
    );

    return () => {
      window.dispatchEvent(new CustomEvent("reintersect:mobile-scroll-source", { detail: null }));
    };
  });

  let zeroVirtualizer = $state<ZeroVirtualizerRef>();
  const itemsCount = $derived(zeroVirtualizer?.getTotalItems());
  const items = $derived(zeroVirtualizer?.getItems());

  let shouldStickToBottom = $state(true);

  const isIdle = new IsIdle({ timeout: 5000 });

  const markMessagesAsRead = useDebounce(async () => {
    if (isIdle.current) return;

    const { client } = z.mutate(mutators.message.readMessages({ fromMemberId: id }));
    await client;
  }, 300);

  export const getLastOwnMessage = () => {
    if (!Array.isArray(items)) return undefined;
    for (const item of items) {
      if (item?.toMemberId === id) return item;
    }
    return undefined;
  };

  export const scrollToBottom = () => {
    if (!itemsCount) return;

    list?.scrollToIndex(itemsCount - 1, {
      align: "end",
    });

    markMessagesAsRead();
  };

  const handleScroll = (offset: number) => {
    if (!list) return;
    shouldStickToBottom = offset - list.getScrollSize() + list.getViewportSize() >= -1.5;
    if (shouldStickToBottom) {
      markMessagesAsRead();
    }
  };

  let messagesWithPersonQueryLengthOld = $state(0);

  $effect(() => {
    if (!(itemsCount && list && shouldStickToBottom)) return;
    if (itemsCount === messagesWithPersonQueryLengthOld) return;

    messagesWithPersonQueryLengthOld = itemsCount;
    list.scrollToIndex(itemsCount - 1, {
      align: "end",
    });

    if (document.hasFocus()) {
      markMessagesAsRead();
    }

    if (itemsCount === 0) return;

    const lastMessageFromSelf = items?.[(itemsCount ?? 0) - 1]?.toMemberId === id;

    if (lastMessageFromSelf) {
      firstNewMessageIndex = null;
    }

    if (!lastMessageFromSelf && isIdle.current) {
      checkedForNewMessages = false;
    }
  });

  let firstNewMessageIndex = $state<number | null>(null);
  let checkedForNewMessages = $state(false);

  watch(
    () => isIdle.current,
    () => {
      if (shouldStickToBottom && !isIdle.current && document.hasFocus()) {
        markMessagesAsRead();
      }
    },
  );

  $effect(() => {
    const items = zeroVirtualizer?.getTotalItems();

    if (checkedForNewMessages) return;
    if (!(items && conversationQuery.current)) return;
    if ((conversationQuery.current?.unreadCount ?? 0) === 0) {
      firstNewMessageIndex = null;
    }

    firstNewMessageIndex = (items ?? 0) - (conversationQuery.current?.unreadCount ?? 0);
    checkedForNewMessages = true;
  });

  let scrolledToFirstNewMessage = $state(false);
  watch(
    () => id,
    () => {
      scrolledToFirstNewMessage = false;
      checkedForNewMessages = false;
      messagesWithPersonQueryLengthOld = 0;
    },
  );

  watch(
    () => [scrolledToFirstNewMessage, itemsCount, conversationQuery.current, list],
    () => {
      if (!(itemsCount && conversationQuery.current && list)) return;

      if (!conversationQuery.current?.unreadCount) return;
      if (scrolledToFirstNewMessage) return;

      firstNewMessageIndex = itemsCount - (conversationQuery.current?.unreadCount ?? 0);

      scrolledToFirstNewMessage = true;
      list.scrollToIndex(firstNewMessageIndex, {
        align: "center",
      });
    },
  );
</script>

<div class="relative h-full w-full min-w-0">
  <div
    class="z-0 flex h-full max-h-full min-h-full w-full max-w-full flex-1 flex-col overflow-y-auto overflow-x-hidden ![overflow-anchor:none]"
    bind:this={containerRef}
  >
    <ZeroVirtualizer
      getSingleQuery={(msgId) => queries.people.oneSingularMessage({ id: msgId, personId: id })}
      toStartRow={(message) => message}
      getPageQuery={(limit, start, dir) =>
        queries.people.messagesPaginated({
          personId: id,
          limit,
          start,
          dir,
        })}
      getRowKey={(message) => message?.id ?? ""}
      scrollRef={containerRef}
      basePageSize={100}
      onscroll={handleScroll}
      loadMoreWhenScrolledByPercentage={0.85}
      reverse
      containerless
      bind:ref={list}
      bind:this={zeroVirtualizer}
    >
      {#snippet beforeItems()}
        <div class="flex-grow"></div>
      {/snippet}
      {#snippet children(message, index, nextMessage, prevMessage)}
        <MessageGroup
          {message}
          {createReaction}
          {removeReaction}
          {prevMessage}
          {nextMessage}
          isFirstMessage={!nextMessage}
          isLastMessage={!prevMessage}
          isFirstNewMessage={index === firstNewMessageIndex && message.fromMemberId === id}
        />
      {/snippet}

      {#snippet loadingMoreItems()}
        <div class="flex items-center justify-center gap-2 py-4 pt-10 text-muted-foreground">
          <LoaderCircle class="size-5 animate-spin" />
        </div>
      {/snippet}

      {#snippet skeleton()}
        <div class="flex flex-col gap-4">
          {#each Array(3) as _, i (i)}
            <MessageGroupSkeleton />
          {/each}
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
      {#snippet error(error)}
        <div class="flex h-[400px] flex-col items-center justify-center gap-2">
          <CircleAlert class="size-10 text-muted-foreground" />
          <p class="max-w-sm text-center text-muted-foreground">
            There was an error loading messages.
          </p>
        </div>
      {/snippet}
    </ZeroVirtualizer>
  </div>
</div>
