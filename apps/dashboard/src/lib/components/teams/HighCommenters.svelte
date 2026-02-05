<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zero";
  import { Avatar } from "@reintersect/ui";
  import { fly } from "svelte/transition";
  import { wrapApollo } from "$lib/utils";
  import { useUnreadComments } from "$lib/hooks";

  interface Props {
    post: NonNullable<ThisPostResult>;
  }

  const { post }: Props = $props();

  const unreadComments = useUnreadComments(() => post);
  $inspect("unreadCount for post", post.id, unreadComments.unreadCount);
  const highCommenters = $derived(
    Object.values(
      post.comments.reduce(
        (acc, comment) => {
          if (!acc[comment.authorId]) {
            acc[comment.authorId] = [];
          }
          acc[comment.authorId].push(comment);
          return acc;
        },
        {} as Record<string, NonNullable<ThisPostResult>["comments"][number][]>
      )
    ).sort((a, b) => b.length - a.length)
  );
</script>

<div
  class="flex max-h-8 min-h-8 w-fit shrink-0 basis-auto items-center gap-2 rounded-full border border-muted-foreground/20 px-2.5 py-1.5"
>
  <div class="flex items-center -space-x-2">
    {#each highCommenters as commenters (commenters[0].authorId)}
      <Avatar.Root class="size-4">
        <Avatar.Image
          src={wrapApollo(commenters[0]?.author?.user?.image)}
          alt={commenters?.[0]?.author?.user?.firstName}
        />
        <Avatar.Fallback class="text-[0.4rem]">
          {commenters?.[0]?.author?.user?.firstName?.[0]}{commenters?.[0]?.author?.user
            ?.lastName?.[0]}
        </Avatar.Fallback>
      </Avatar.Root>
    {/each}
  </div>
  <div class="relative">
    <p class="text-xs text-transparent">
      {post.comments.length}
      <span class="text-muted-foreground">replies </span>
      <span class="text-muted-foreground">
        {unreadComments.unreadCount > 0 ? `(${unreadComments.unreadCount} new)` : ""}
      </span>
    </p>
    {#key post.comments.length}
      <p
        class="absolute inset-0 text-nowrap text-xs text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.comments.length}
      </p>
    {/key}
  </div>
</div>
