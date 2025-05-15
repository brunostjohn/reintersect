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
    globalTime: Date;
    contents: { message: unknown; time: Date }[];
  }

  const { fromUser, globalTime, contents }: Props = $props();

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

  let moment = $state(getTimeDisplay(globalTime));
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
          //   if (isLastPost && entry.isIntersecting) {
          //     fetchNextPage();
          //   }
        }
      )
    );
  });

  $effect(() => {
    const now = momentInstance();
    const postDate = momentInstance(globalTime);
    const diffInDays = now.diff(postDate, "days");

    // Only set up interval for relative times (less than 2 days old) and when visible
    if (diffInDays < 2 && isVisible) {
      const interval = setInterval(() => {
        moment = getTimeDisplay(globalTime);
      }, 1000);
      return () => clearInterval(interval);
    }
  });
</script>

<div class="flex flex-col">
  <div
    class="hover:bg-muted/50 flex gap-2 px-4 py-0.5 pt-2"
    class:mb-3={contents.length === 1}
    bind:this={containerDiv}
  >
    <Avatar.Root>
      <Avatar.Fallback>
        {fromUser.user.firstName?.charAt(0) ?? ""}
        {fromUser.user.lastName?.charAt(0) ?? ""}
      </Avatar.Fallback>
      <Avatar.Image src={fromUser.user.imageUrl} />
    </Avatar.Root>
    <div>
      <div class="mb-2 flex items-center gap-2">
        <p class="font-semibold leading-none">
          {fromUser.user.firstName}
          {fromUser.user.lastName}
        </p>
        <p class="text-muted-foreground text-xs leading-none">
          {moment}
        </p>
      </div>
      <Tiptap
        json={contents[0].message as JSONContent}
        disableDefaultExtensions
        fuckYourPadding
        editable={false}
        autofocus={false}
        class=""
      />
    </div>
  </div>

  {#if contents.length > 1}
    {#each contents.slice(1) as content, i}
      <div class="hover:bg-muted/50 px-4 py-0.5" class:mb-3={i === contents.length - 2}>
        <Tiptap
          json={content.message as JSONContent}
          fuckYourPadding
          disableDefaultExtensions
          editable={false}
          autofocus={false}
          class="pl-6"
        />
      </div>
    {/each}
  {/if}
</div>
