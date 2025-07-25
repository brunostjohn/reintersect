<script lang="ts">
  import type { InferOutput } from "$lib/backendClient";
  import { Avatar } from "@reintersect/ui";
  import { fly } from "svelte/transition";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number];
  }

  const { post }: Props = $props();
</script>

<div
  class="border-muted-foreground/20 flex max-h-9 min-h-9 w-fit shrink-0 basis-auto items-center gap-2 rounded-full border px-3 py-2"
>
  <div class="flex items-center -space-x-2">
    {#each post.highCommenters as commenter (commenter.id)}
      <Avatar.Root class="size-4">
        <Avatar.Image src={commenter.image} alt={commenter.firstName} />
        <Avatar.Fallback class="text-[0.4rem]">
          {commenter.firstName?.[0]}{commenter.lastName?.[0]}
        </Avatar.Fallback>
      </Avatar.Root>
    {/each}
  </div>
  <div class="relative">
    <p class="text-sm text-transparent">
      {post.commentCount} <span class="text-muted-foreground">replies</span>
    </p>
    {#key post.commentCount}
      <p
        class="text-muted-foreground absolute inset-0 text-nowrap text-sm"
        transition:fly={{ y: 10, duration: 100 }}
      >
        {post.commentCount}
      </p>
    {/key}
  </div>
</div>
