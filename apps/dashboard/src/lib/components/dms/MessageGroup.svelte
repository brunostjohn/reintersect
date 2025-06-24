<script lang="ts" module>
  // eslint-disable-next-line
  import momentInstance from "moment";

  const getTimeDisplay = (date: string | Date) => {
    const now = momentInstance();
    const postDate = momentInstance(date);
    const diffInMinutes = now.diff(postDate, "minutes");
    const diffInHours = now.diff(postDate, "hours");

    if (diffInMinutes < 1) {
      return { time: "Just now", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes === 1) {
      return { time: "A moment ago", nextUpdate: now.add(1, "minute").startOf("minute") };
    }

    if (diffInMinutes < 60) {
      return {
        time: `${diffInMinutes} minutes ago`,
        nextUpdate: now.add(1, "minute").startOf("minute"),
      };
    }

    if (diffInHours === 1) {
      return { time: "An hour ago", nextUpdate: now.add(1, "hour").startOf("hour") };
    }

    if (diffInHours <= 3) {
      return {
        time: `${diffInHours} hours ago`,
        nextUpdate: now.add(1, "hour").startOf("hour"),
      };
    }

    if (diffInHours < 48) {
      if (postDate.isSame(now, "day")) {
        return {
          time: postDate.format("HH:MM"),
          nextUpdate: now.add(1, "day").startOf("day"),
        };
      }

      return {
        time: `Yesterday @ ${postDate.format("HH:MM")}`,
        nextUpdate: now.add(1, "day").startOf("day"),
      };
    }

    if (postDate.isSame(now, "week")) {
      return { time: postDate.format("dddd @ HH:MM"), nextUpdate: undefined };
    }

    return { time: postDate.format("MMM D, YYYY @ HH:MM"), nextUpdate: undefined };
  };
</script>

<script lang="ts">
  import { Avatar } from "@reintersect/ui";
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

  let moment = $state(getTimeDisplay(time));
  let isVisible = $state(false);
  let timeUntilNextUpdate = $derived(
    moment.nextUpdate ? moment.nextUpdate.diff(momentInstance(), "milliseconds") : null
  );

  let timeout = $state<number | null>(null);

  let containerDiv = $state<HTMLDivElement | null>(null);
  $effect(() => {
    untrack(() =>
      useIntersectionObserver(
        () => containerDiv,
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isVisible = entry.isIntersecting;
        }
      )
    );
  });

  $effect(() => {
    if (!isVisible) {
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      return;
    }

    timeout = setTimeout(() => {
      moment = getTimeDisplay(time);
    }, timeUntilNextUpdate ?? 0) as unknown as number;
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
            {moment.time}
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
