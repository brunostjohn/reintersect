<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import momentInstance from "moment";
  import type { JSONContent } from "@tiptap/core";
  import type { InferOutput } from "$lib/backendClient";
  import { Tiptap } from "../ui";
  import { useIntersectionObserver } from "runed";
  import { untrack } from "svelte";

  interface Props {
    comment: Exclude<
      InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["comment"][":commentId"]["get"],
      Response
    >;
  }

  const { comment }: Props = $props();

  const getTimeDisplay = (date: string | Date) => {
    const now = momentInstance();
    const postDate = momentInstance(date);
    const diffInDays = now.diff(postDate, "days");

    return diffInDays >= 2 ? postDate.format("MMM D, YYYY") : postDate.fromNow();
  };

  let moment = $state(getTimeDisplay(comment.createdAt));
  let containerDiv = $state<HTMLDivElement | null>(null);
  let isVisible = $state(false);

  useIntersectionObserver(
    () => containerDiv,
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      isVisible = entry.isIntersecting;
    }
  );

  $effect(() => {
    const now = momentInstance();
    const postDate = momentInstance(comment.createdAt);
    const diffInDays = now.diff(postDate, "days");

    // Only set up interval for relative times (less than 2 days old) and when visible
    if (diffInDays < 2 && isVisible) {
      const interval = setInterval(() => {
        moment = getTimeDisplay(comment.createdAt);
      }, 1000);
      return () => clearInterval(interval);
    }
  });
</script>

<div class="flex items-start gap-2 p-4" bind:this={containerDiv}>
  <Avatar.Root class="h-8 w-8">
    <Avatar.Image src={comment.author.user.imageUrl} />
    <Avatar.Fallback class="bg-muted-foreground/20 text-sm">
      {comment.author.user.firstName?.[0]}{comment.author.user.lastName?.[0]}
    </Avatar.Fallback>
  </Avatar.Root>
  <div class="flex w-full flex-col">
    <div class="flex w-full flex-row justify-between">
      <p class="text-xs font-semibold">
        {comment.author.user.firstName}
        {comment.author.user.lastName}
      </p>
      <p class="text-xs text-muted-foreground">
        {moment}
      </p>
    </div>
    <div>
      <Tiptap json={comment.content as JSONContent} editable={false} autofocus={false} />
    </div>
  </div>
</div>
