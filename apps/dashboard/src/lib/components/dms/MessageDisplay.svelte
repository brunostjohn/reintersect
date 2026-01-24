<script lang="ts">
  import { Virtualizer, VList } from "virtua/svelte";
  import { Sticker } from "@reintersect/ui/icons";
  import MessageGroup from "./MessageGroup.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { useDebounce, watch } from "runed";
  import { IsIdle } from "runed";
  import DevMessageSender from "./DevMessageSender.svelte";
  import { dev } from "$lib/utils";
  interface Props {
    id: string;
    name: string;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
  }

  const { id, name, createReaction, removeReaction }: Props = $props();
  const z = useZero();
  const messagesWithPersonQuery = useZeroQuery((ctx) =>
    queries.people.messagesWithPerson({ memberId: ctx.memberId, personId: id })
  );

  const conversationQuery = useZeroQuery((ctx) =>
    queries.people.conversation({ memberId: ctx.memberId, fromMemberId: id })
  );

  let list = $state<ReturnType<typeof Virtualizer> | undefined>();
  let shouldStickToBottom = $state(true);

  const isIdle = new IsIdle({ timeout: 5000 });

  const markMessagesAsRead = useDebounce(async () => {
    if (isIdle.current) return;

    const { client } = z.mutate(mutators.message.readMessages({ fromMemberId: id }));
    await client;
  }, 300);

  export const scrollToBottom = () => {
    if (!list || !messagesWithPersonQuery.current) return;
    list.scrollToIndex(messagesWithPersonQuery.current.length - 1, {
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
    console.log({
      messagesWithPersonQuery: messagesWithPersonQuery.current,
      list,
      shouldStickToBottom,
      messagesWithPersonQueryLengthOld,
    });
    if (!messagesWithPersonQuery.current || !list || !shouldStickToBottom) return;
    if (messagesWithPersonQuery.current.length === messagesWithPersonQueryLengthOld) return;

    messagesWithPersonQueryLengthOld = messagesWithPersonQuery.current.length;

    list.scrollToIndex(messagesWithPersonQuery.current.length - 1, {
      align: "end",
    });

    if (document.hasFocus()) {
      markMessagesAsRead();
    }

    if (messagesWithPersonQuery.current.length === 0) return;

    const lastMessageFromSelf =
      messagesWithPersonQuery?.current[messagesWithPersonQuery.current.length - 1].toMemberId ===
      id;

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
    }
  );

  $effect(() => {
    if (checkedForNewMessages) return;
    if (!messagesWithPersonQuery.current || !conversationQuery.current) return;

    if ((conversationQuery.current?.unreadCount ?? 0) === 0) {
      firstNewMessageIndex = null;
    }

    firstNewMessageIndex =
      messagesWithPersonQuery.current?.length - (conversationQuery.current?.unreadCount ?? 0);
    checkedForNewMessages = true;
  });

  let scrolledToFirstNewMessage = $state(false);
  watch(
    () => [id],
    () => {
      scrolledToFirstNewMessage = false;
      checkedForNewMessages = false;
    }
  );
  watch(
    () => [
      scrolledToFirstNewMessage,
      messagesWithPersonQuery.current,
      conversationQuery.current,
      list,
    ],
    () => {
      if (!messagesWithPersonQuery.current || !conversationQuery.current || !list) return;

      if (!conversationQuery.current?.unreadCount) return;

      firstNewMessageIndex =
        messagesWithPersonQuery.current?.length - (conversationQuery.current?.unreadCount ?? 0);

      if (firstNewMessageIndex !== null) {
        list.scrollToIndex(firstNewMessageIndex, {
          align: "center",
        });
      }
    }
  );
</script>

<div class="relative h-full w-full">
  {#if messagesWithPersonQuery.current}
    {#if messagesWithPersonQuery.current.length === 0}
      <div
        class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden"
      >
        <div class="flex h-[400px] flex-col items-center justify-center gap-2">
          <Sticker class="text-muted-foreground size-10" />
          <p class="text-muted-foreground max-w-sm text-center">
            This is the start of your conversation with {name}. Why not send them a message?
          </p>
        </div>
      </div>
    {:else}
      <div
        class="z-0 h-full max-h-full min-h-full w-full max-w-full overflow-y-auto overflow-x-hidden"
      >
        <VList
          data={messagesWithPersonQuery.current}
          getKey={(message) => message?.id ?? ""}
          bind:this={list}
          onscroll={handleScroll}
        >
          {#snippet children(message, index)}
            {#if message}
              <MessageGroup
                {message}
                {createReaction}
                {removeReaction}
                prevMessage={index > 0 ? messagesWithPersonQuery.current[index - 1] : null}
                nextMessage={index < messagesWithPersonQuery.current.length - 1
                  ? messagesWithPersonQuery.current[index + 1]
                  : null}
                isLastMessage={index === 0}
                isFirstMessage={index === messagesWithPersonQuery.current.length - 1}
                isFirstNewMessage={index === firstNewMessageIndex && message.fromMemberId === id}
              />
            {/if}
          {/snippet}
        </VList>
      </div>
    {/if}
  {/if}
  {#if dev}
    <DevMessageSender toMemberId={id} {z} />
  {/if}
</div>
