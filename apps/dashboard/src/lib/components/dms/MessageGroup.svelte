<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import momentInstance from "moment";
  import { useIntersectionObserver } from "runed";
  import { untrack } from "svelte";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "../ui";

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

  const {
    fromUser,
    time,
    contents,
    isFullMessage,
    isFirstMessage,
    isLastMessage,
    isNextFullMessage,
    isPrevFullMessage,
  }: Props = $props();

  const getTimeDisplay = (date: string | Date) => {
    const now = momentInstance();
    const postDate = momentInstance(date);
    const diffInMinutes = now.diff(postDate, "minutes");
    const diffInHours = now.diff(postDate, "hours");
    const diffInDays = now.diff(postDate, "days");

    if (diffInMinutes < 1) {
      return "Just now";
    }

    if (diffInHours >= 1) {
      return postDate.format("HH:mm");
    }

    if (diffInDays >= 2) {
      return postDate.format("MMM D, YYYY");
    }

    return postDate.fromNow();
  };

  let moment = $state(getTimeDisplay(time));
  let isVisible = $state(false);
  let containerDiv = $state<HTMLDivElement | null>(null);
  $effect(() => {
    untrack(() =>
      useIntersectionObserver(
        () => containerDiv,
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isVisible = entry.isIntersecting;

          // Handle infinite loading if this is the last post
          // if (i === 0 && j === 0 && entry.isIntersecting) {
          //   fetchMore();
          // }
        }
      )
    );
  });

  $effect(() => {
    const now = momentInstance();
    const postDate = momentInstance(time);
    const diffInDays = now.diff(postDate, "days");

    // Only set up interval for relative times (less than 2 days old) and when visible
    if (diffInDays < 2 && isVisible) {
      const interval = setInterval(() => {
        moment = getTimeDisplay(time);
      }, 1000);
      return () => clearInterval(interval);
    }
  });
</script>

<div
  class="flex max-w-full flex-col overflow-hidden"
  class:pt-20={isFirstMessage}
  class:pb-40={isLastMessage}
>
  <div
    class="flex max-w-full gap-2 overflow-hidden px-4 hover:bg-muted/50"
    class:pt-2={isFullMessage}
    class:pb-2={isNextFullMessage}
    bind:this={containerDiv}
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
            {moment}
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
            editMode={false}
            class="max-w-full overflow-hidden"
          />
        {/key}
      </div>
    {/if}
  </div>
</div>
