<script lang="ts">
  import { Virtualizer } from "virtua/svelte";
  import { LoaderCircle, Sticker } from "@reintersect/ui/icons";
  import { eden } from "$lib/backendClient";
  import { reactiveQueryArgs } from "$lib/hooks";
  import MessageGroup from "./MessageGroup.svelte";

  interface Props {
    id: string;
    limit: number;
    name: string;
    isFetching: boolean;
  }

  const { id, limit, name, isFetching }: Props = $props();

  const messages = eden
    .message(reactiveQueryArgs(() => ({ toMemberId: id })))
    .get.createInfiniteQuery(
      reactiveQueryArgs(() => ({ limit })),
      {
        getNextPageParam: (lastPage) => lastPage?.nextCursor,
      }
    );

  export const fetchMore = () => {
    $messages.fetchNextPage();
  };

  // const processedMessages = $derived.by(() => {
  //   if (!$messages.data) return [];
  //   const { pages } = $messages.data;
  //   const allMessages = pages.map(({ messages }) => messages).flat();

  //   return allMessages
  //     .map((message, index) => {
  //       const isFirstMessage = index === 0;
  //       const prevMessage = allMessages[index - 1];

  //       const isFullMessage =
  //         isFirstMessage ||
  //         message.fromMemberId !== prevMessage.fromMemberId ||
  //         new Date(message.createdAt).getTime() - new Date(prevMessage.createdAt).getTime() > 10000;

  //       return {
  //         fromUser: message.fromMember,
  //         time: message.createdAt,
  //         contents: message.content,
  //         isFullMessage,
  //       };
  //     })
  //     .reverse();
  // });

  const processedMessages = $derived(
    $messages.data?.pages
      .map(({ messages }) => messages)
      .flat()
      .map((message, index, array) => {
        const isFirstMessage = index === array.length - 1;
        const prevMessage = array[index + 1];
        const nextMessage = array[index - 1];
        const isFullMessage =
          isFirstMessage ||
          message.fromMemberId !== prevMessage.fromMemberId ||
          new Date(message.createdAt).getTime() - new Date(prevMessage.createdAt).getTime() > 10000;

        const isPrevFullMessage =
          prevMessage &&
          (message.fromMemberId !== prevMessage.fromMemberId ||
            new Date(message.createdAt).getTime() - new Date(prevMessage.createdAt).getTime() >
              10000);

        const isNextFullMessage =
          nextMessage &&
          (message.fromMemberId !== nextMessage.fromMemberId ||
            new Date(nextMessage.createdAt).getTime() - new Date(message.createdAt).getTime() >
              10000);

        return {
          fromUser: message.fromMember,
          time: message.createdAt,
          contents: message.content,
          isFullMessage,
          id: message.id,
          isFirstMessage,
          isLastMessage: index === 0,
          isNextFullMessage,
          isPrevFullMessage,
        };
      })
      .reverse()
  );

  let list = $state<ReturnType<typeof Virtualizer> | undefined>();
  let shouldStickToBottom = $state(true);
  let isPrepend = $state(false);

  export const setPrepend = (value: boolean) => {
    isPrepend = value;
  };

  const handleScroll = (offset: number) => {
    if (!list) return;

    shouldStickToBottom = offset - list.getScrollSize() + list.getViewportSize() >= -1.5;

    if (offset > 500) return;

    isPrepend = true;
    if (!$messages.hasNextPage) return;
    $messages.fetchNextPage();
  };

  let processedMessagesLengthOld = $state(0);

  $effect(() => {
    if (!processedMessages || !list || !shouldStickToBottom) return;
    if (processedMessages.length === processedMessagesLengthOld) return;

    processedMessagesLengthOld = processedMessages.length;

    list.scrollToIndex(processedMessages.length - 1, {
      align: "end",
    });
  });
</script>

{#if processedMessages}
  {#if processedMessages.length === 0}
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
      <Virtualizer
        data={processedMessages}
        getKey={({ id }) => id}
        bind:this={list}
        onscroll={handleScroll}
        shift={isPrepend}
      >
        {#snippet children(item)}
          <MessageGroup {...item} />
        {/snippet}
      </Virtualizer>
    </div>
  {/if}
{/if}
