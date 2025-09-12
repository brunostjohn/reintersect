<script lang="ts">
  import type { ThisPostResult } from "@reintersect/backend/zeroSchema";
  import { Avatar } from "@reintersect/ui";
  import { fly } from "svelte/transition";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    post: ThisPostResult;
  }

  const { post }: Props = $props();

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
        {} as Record<string, ThisPostResult["comments"][number][]>
      )
    ).sort((a, b) => b.length - a.length)
  );
</script>

<div
  class="border-muted-foreground/20 flex max-h-9 min-h-9 w-fit shrink-0 basis-auto items-center gap-2 rounded-full border px-3 py-2"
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
    <p class="text-sm text-transparent">
      {post.comments.length} <span class="text-muted-foreground">replies</span>
    </p>
    {#key post.comments.length}
      <p
        class="text-muted-foreground absolute inset-0 text-nowrap text-sm"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.comments.length}
      </p>
    {/key}
  </div>
</div>
