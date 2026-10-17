<script lang="ts">
  import type { CirclePost } from "$lib/components/teams/types";
  import { m } from "@reintersect/copy/messages";
  import { postCounts } from "@reintersect/zero/helpers";
  import { fly } from "svelte/transition";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";

  interface Props {
    post: CirclePost;
  }

  const { post }: Props = $props();

  const replies = $derived(postCounts(post).commentCount);
</script>

<div class="flex w-fit shrink-0 select-none basis-auto items-center gap-2 pl-1">
  <div class="flex items-center -space-x-2">
    {#each post.topCommenters as commenter (commenter.memberId)}
      <RowAvatar
        sizes="16px"
        memberId={commenter.memberId}
        user={commenter.member?.user ?? null}
        class="size-4 ring-2 ring-background"
      />
    {/each}
  </div>
  <div class="relative">
    <p class="text-xs text-transparent">
      {replies}
      <span class="text-muted-foreground"
        >{m.circles_high_commenters_replies({ count: replies })}
      </span>
    </p>
    {#key replies}
      <p
        class="absolute inset-0 text-nowrap text-xs text-muted-foreground"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {replies}
      </p>
    {/key}
  </div>
</div>
