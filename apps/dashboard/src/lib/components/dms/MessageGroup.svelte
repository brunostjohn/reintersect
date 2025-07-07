<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import type { JSONContent } from "@tiptap/core";
  import { useTimestamp } from "$lib/hooks";
  import { Tiptap } from "@reintersect/ui";

  interface Props {
    fromUser: {
      user: {
        firstName: string | null;
        lastName: string | null;
        imageUrl: string | null;
      };
    };
    time: Date;
    contents: unknown;
    isFullMessage: boolean;
    isFirstMessage: boolean;
    isLastMessage: boolean;
    isNextFullMessage: boolean;
    isPrevFullMessage: boolean;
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
  }: Props = $props();

  let timestamp = useTimestamp(() => ({ time }));
</script>

<div
  bind:this={timestamp.element}
  class="flex max-w-full flex-col overflow-hidden"
  class:pt-20={isFirstMessage}
  class:pb-40={isLastMessage}
>
  <div
    class="flex max-w-full gap-2 overflow-hidden px-4 hover:bg-muted/50"
    class:pt-2={isFullMessage}
    class:pb-2={isNextFullMessage}
  >
    {#if isFullMessage}
      <Avatar.Root>
        <Avatar.Fallback>
          {fromUser.user.firstName?.charAt(0) ?? ""}{fromUser.user.lastName?.charAt(0) ?? ""}
        </Avatar.Fallback>
        <Avatar.Image src={fromUser.user.imageUrl} />
      </Avatar.Root>
      <div class="max-w-full overflow-hidden">
        <div class="mb-2 flex items-center gap-2">
          <p class="font-semibold leading-none">
            {fromUser.user.firstName}
            {fromUser.user.lastName}
          </p>
          <p class="text-xs leading-none text-muted-foreground">
            {timestamp.time}
          </p>
        </div>
        {#key contents}
          <Tiptap
            json={contents as JSONContent}
            disableDefaultExtensions
            fuckYourPadding
            editable={false}
            autofocus={false}
            class=""
          />
        {/key}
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
          />
        {/key}
      </div>
    {/if}
  </div>
</div>
