<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import { m } from "@reintersect/copy/messages";
  import { fly } from "svelte/transition";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";

  interface Props {
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  }

  const { post }: Props = $props();
</script>

<div
  class="flex max-h-9 min-h-9 w-fit shrink-0 select-none basis-auto items-center gap-1.5 border-muted-foreground/20 pl-1"
>
  <div class="flex items-center -space-x-2">
    {#each post.topCommenters as commenter (commenter.memberId)}
      <AvatarWrapper
        sizes="16px"
        memberId={commenter.memberId}
        user={commenter.member?.user ?? null}
        class="size-4 ring-2 ring-background"
      />
    {/each}
  </div>
  <div class="relative">
    <p class="text-sm text-transparent">
      {post.commentCount}
      <span class="text-muted-foreground"
        >{m.circles_high_commenters_replies({ count: post.commentCount })}</span
      >
    </p>
    {#key post.commentCount}
      <p
        class="absolute inset-0 text-nowrap text-sm text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.commentCount}
      </p>
    {/key}
  </div>
</div>
