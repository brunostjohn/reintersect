<script lang="ts">
  import { Avatar, Tooltip } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "@reintersect/ui/tiptap";
  import Timestamp from "./Timestamp.svelte";
  import MessageGroupActions from "./MessageGroupActions.svelte";
  import type { MessagesWithPersonResult } from "@reintersect/backend/zeroSchema";
  import MessageReactionList from "./MessageReactionList.svelte";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    fromUser: {
      user: {
        firstName: string | null;
        lastName: string | null;
        image: string | null;
      };
    };
    time: Date;
    contents: unknown;
    isFullMessage: boolean;
    isFirstMessage: boolean;
    isLastMessage: boolean;
    isNextFullMessage: boolean;
    isPrevFullMessage: boolean;
    id: string;
    reactions?: MessagesWithPersonResult[number]["reactions"];
    createReaction: (messageId: string, reaction: string) => void;
    removeReaction: (messageId: string, reaction: string) => void;
  }

  // eslint-disable-next-line svelte/no-unused-props
  const {
    fromUser,
    time,
    contents,
    isFullMessage,
    isFirstMessage,
    isLastMessage,
    isNextFullMessage,
    id,
    reactions = [],
    createReaction,
    removeReaction,
  }: Props = $props();

  let mouseInTooltip = $state(false);
  let mouseInTrigger = $state(false);
  let emojiPickerOpen = $state(false);
  const triggerOpenActions = $derived(mouseInTooltip || mouseInTrigger || emojiPickerOpen);
  let tooltipTrigger = $state<HTMLDivElement | null>(null);
</script>

<div
  class="flex max-w-full flex-col overflow-hidden"
  class:pt-20={isFirstMessage}
  class:pb-40={isLastMessage}
>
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
          {fromUser.user.firstName?.charAt(0) ?? ""}{fromUser.user.lastName?.charAt(0) ?? ""}
        </Avatar.Fallback>
        <Avatar.Image src={wrapApollo(fromUser.user.image)} />
      </Avatar.Root>
      <div class="max-w-full overflow-hidden">
        <div class="mb-2 flex items-center gap-2">
          <p class="font-semibold leading-none">
            {fromUser.user.firstName}
            {fromUser.user.lastName}
          </p>
          <Timestamp {time} />
        </div>
        {#key contents}
          <Tiptap
            json={contents as JSONContent}
            disableDefaultExtensions
            fuckYourPadding
            editable={false}
            autofocus={false}
            class=""
            type="messages"
          />
        {/key}
        {#if reactions.length > 0}
          <MessageReactionList {reactions} {createReaction} {removeReaction} messageId={id} />
        {/if}
      </div>
    {:else}
      <div class="max-w-full overflow-hidden pl-12">
        {#key contents}
          <Tiptap
            json={contents as JSONContent}
            disableDefaultExtensions
            fuckYourPadding
            editable={false}
            autofocus={false}
            class="max-w-full overflow-hidden"
            type="messages"
          />
        {/key}
        {#if reactions.length > 0}
          <MessageReactionList {reactions} {createReaction} {removeReaction} messageId={id} />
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
        <MessageGroupActions messageId={id} bind:open={emojiPickerOpen} {createReaction} />
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
</div>
