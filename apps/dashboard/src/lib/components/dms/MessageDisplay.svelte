<script lang="ts">
  import { Virtualizer, VList } from "virtua/svelte";
  import { Sticker } from "@reintersect/ui/icons";
  import { useSession } from "$lib/hooks";
  import MessageGroup from "./MessageGroup.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { messagesWithPerson } from "@reintersect/backend/zeroSchema";

  interface Props {
    id: string;
    name: string;
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
  }

  const { id, name, createReaction, removeReaction }: Props = $props();

  const session = useSession();

  const messagesWithPersonQuery = useZeroQuery(() =>
    messagesWithPerson(
      {
        memberId: $session.data?.member?.id ?? "",
        orgId: $session.data?.member?.organizationId ?? "",
        userId: $session.data?.member?.userId ?? "",
      },
      id
    )
  );

  // const processedMessages = $derived(
  //   messagesWithPersonQuery.current?.map((message, index, array) => {
  //     const isFirstMessage = index === array.length - 1;
  //     const prevMessage = array[index + 1];
  //     const nextMessage = array[index - 1];
  //     const isFullMessage =
  //       isFirstMessage ||
  //       message.fromMemberId !== prevMessage.fromMemberId ||
  //       new Date(message.createdAt).getTime() - new Date(prevMessage.createdAt).getTime() > 10000;

  //     const isPrevFullMessage =
  //       prevMessage &&
  //       (message.fromMemberId !== prevMessage.fromMemberId ||
  //         new Date(message.createdAt).getTime() - new Date(prevMessage.createdAt).getTime() >
  //           10000);

  //     const isNextFullMessage =
  //       nextMessage &&
  //       (message.fromMemberId !== nextMessage.fromMemberId ||
  //         new Date(nextMessage.createdAt).getTime() - new Date(message.createdAt).getTime() >
  //           10000);

  //     return {
  //       fromUser: message.fromMember,
  //       time: message.createdAt,
  //       contents: message.content,
  //       isFullMessage,
  //       id: message.id,
  //       isFirstMessage,
  //       isLastMessage: index === 0,
  //       isNextFullMessage,
  //       isPrevFullMessage,
  //       reactions: message.reactions,
  //     };
  //   })
  // );

  let list = $state<ReturnType<typeof Virtualizer> | undefined>();
  let shouldStickToBottom = $state(true);
  let isPrepend = $state(false);

  export const scrollToBottom = () => {
    if (!list || !messagesWithPersonQuery.current) return;
    list.scrollToIndex(messagesWithPersonQuery.current.length - 1, {
      align: "end",
    });
  };

  export const setPrepend = (value: boolean) => {
    isPrepend = value;
  };

  const handleScroll = (offset: number) => {
    if (!list) return;

    shouldStickToBottom = offset - list.getScrollSize() + list.getViewportSize() >= -1.5;

    if (offset > 500) return;

    isPrepend = true;
  };

  let messagesWithPersonQueryLengthOld = $state(0);

  $effect(() => {
    if (!messagesWithPersonQuery.current || !list || !shouldStickToBottom) return;
    if (messagesWithPersonQuery.current.length === messagesWithPersonQueryLengthOld) return;

    messagesWithPersonQueryLengthOld = messagesWithPersonQuery.current.length;

    list.scrollToIndex(messagesWithPersonQuery.current.length - 1, {
      align: "end",
    });
  });
</script>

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
        getKey={({ id }) => id}
        bind:this={list}
        onscroll={handleScroll}
        shift={!isPrepend}
      >
        {#snippet children(message, index)}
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
          />
        {/snippet}
      </VList>
    </div>
  {/if}
{/if}
