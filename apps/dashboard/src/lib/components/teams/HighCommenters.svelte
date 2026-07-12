<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { fly } from "svelte/transition";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.circles.postsInCircle>>[number];
  }

  const { post }: Props = $props();
</script>

<div class="flex w-fit shrink-0 basis-auto items-center gap-2 pl-1">
  <div class="flex items-center -space-x-2">
    {#each post.topCommenters as commenter (commenter.memberId)}
      <AvatarWrapper memberId={commenter.memberId} class="size-4" />
    {/each}
  </div>
  <div class="relative">
    <p class="text-xs text-transparent">
      {post.commentCount}
      <span class="text-muted-foreground">replies </span>
    </p>
    {#key post.commentCount}
      <p
        class="absolute inset-0 text-nowrap text-xs text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.commentCount}
      </p>
    {/key}
  </div>
</div>
