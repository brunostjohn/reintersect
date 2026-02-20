<script lang="ts">
  import { Avatar, Tooltip, Timestamp } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import MessageGroupActions from "./MessageGroupActions.svelte";
  import type { MessagesWithPersonResult } from "@reintersect/backend/zero";
  import MessageReactionList from "./MessageReactionList.svelte";
  import { wrapApollo } from "$lib/utils";
  import { useStaticDocument } from "@reintersect/ui";
  import { getAllContexts } from "svelte";
  import NewMessageIndicator from "./NewMessageIndicator.svelte";
  import { MaybeStaticContent } from "@reintersect/ui/tiptap";

  interface Props {
    prevMessage: MessagesWithPersonResult[number] | null;
    nextMessage: MessagesWithPersonResult[number] | null;
    isFirstMessage: boolean;
    isLastMessage: boolean;
    message: MessagesWithPersonResult[number];
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
    isFirstNewMessage: boolean;
  }

  const {
    prevMessage,
    nextMessage,
    isFirstMessage,
    isLastMessage,
    message,
    createReaction,
    removeReaction,
    isFirstNewMessage,
  }: Props = $props();

  const isFullMessage = $derived(
    isLastMessage ||
      message.fromMemberId !== prevMessage?.fromMemberId ||
      message.createdAt - prevMessage?.createdAt > 10000
  );

  const isNextFullMessage = $derived(
    nextMessage
      ? message.fromMemberId !== nextMessage.fromMemberId ||
          nextMessage.createdAt - message.createdAt > 10000
      : false
  );

  let mouseInTooltip = $state(false);
  let mouseInTrigger = $state(false);
  let emojiPickerOpen = $state(false);
  const triggerOpenActions = $derived(mouseInTooltip || mouseInTrigger || emojiPickerOpen);
  let tooltipTrigger = $state<HTMLDivElement | null>(null);

  const contexts = getAllContexts();
</script>

<div
  class="flex max-w-full flex-col overflow-hidden"
  class:pt-20={isLastMessage}
  class:pb-40={isFirstMessage}
>
  {#if isFirstNewMessage}
    <NewMessageIndicator />
  {/if}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    onmouseenter={() => {
      mouseInTrigger = true;
    }}
    onmouseleave={() => {
      mouseInTrigger = false;
    }}
    class="flex max-w-full gap-2 overflow-hidden bg-opacity-30 px-4 transition-colors"
    class:bg-muted={triggerOpenActions}
    class:pt-2={isFullMessage}
    class:pb-2={isNextFullMessage}
    bind:this={tooltipTrigger}
  >
    {#if isFullMessage}
      <Avatar.Root>
        <Avatar.Fallback>
          {message?.fromMember?.user?.firstName?.charAt(0) ??
            ""}{message?.fromMember?.user?.lastName?.charAt(0) ?? ""}
        </Avatar.Fallback>
        <Avatar.Image src={wrapApollo(message?.fromMember?.user?.image)} loading="lazy" />
      </Avatar.Root>
      <div class="max-w-full overflow-hidden">
        <div class="mb-2 flex items-center gap-2">
          <p class="font-semibold leading-none">
            {message?.fromMember?.user?.firstName}
            {message?.fromMember?.user?.lastName}
          </p>
          <Timestamp size="xs" time={message?.createdAt} />
        </div>
        <div class="overflow-wrap-anywhere max-w-none break-words">
          <MaybeStaticContent
            content={message?.content as JSONContent}
            type="messages"
            editable={false}
            config={{
              smallerHeadings: true,
            }}
          />
        </div>

        {#if message?.reactions?.length > 0}
          <MessageReactionList
            reactions={message?.reactions}
            {createReaction}
            {removeReaction}
            messageId={message?.id}
          />
        {/if}
      </div>
    {:else}
      <div class="max-w-full overflow-hidden pl-12">
        <div class="overflow-wrap-anywhere max-w-none break-words">
          <MaybeStaticContent
            content={message?.content as JSONContent}
            type="messages"
            editable={false}
            config={{
              smallerHeadings: true,
            }}
          />
        </div>
        {#if message?.reactions?.length > 0}
          <MessageReactionList
            reactions={message?.reactions}
            {createReaction}
            {removeReaction}
            messageId={message?.id}
          />
        {/if}
      </div>
    {/if}
  </div>
  <Tooltip.Root
    delayDuration={0}
    disableCloseOnTriggerClick
    onOpenChange={(open) => {
      if (!open) {
        emojiPickerOpen = false;
      }
    }}
    open={triggerOpenActions}
  >
    <Tooltip.Portal to={document.body}>
      <Tooltip.Content
        customAnchor={tooltipTrigger}
        side="right"
        align="center"
        class="!animate-none rounded-full"
        avoidCollisions={false}
        sideOffset={-80}
        onmouseenter={() => {
          mouseInTooltip = true;
        }}
        onmouseleave={() => {
          mouseInTooltip = false;
        }}
      >
        <MessageGroupActions messageId={message?.id} bind:open={emojiPickerOpen} {createReaction} />
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
</div>
