<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { NewPost, MessageBoardEmptyState, MessageBoardPostPreview } from "$lib/components/teams";
  import { useTitle } from "$lib/hooks";
  import { postsInCircle, thisCircle } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";
  import { WindowVirtualizer } from "virtua/svelte";

  const { data }: PageProps = $props();

  const postsInCircleQuery = useZeroQuery((auth) => postsInCircle(auth, data.slug));

  const teamQuery = useZeroQuery((auth) => thisCircle(auth, data.slug));

  useTitle((titleStore) => {
    if (teamQuery.current?.emoji && teamQuery.current?.name) {
      titleStore.title = `${teamQuery.current?.emoji}${teamQuery.current?.name} | Reintersect`;
    }
  });
</script>

<NewPost teamName={teamQuery.current?.name} teamSlug={data.slug} />
<div class="mt-8 flex flex-col">
  {#if postsInCircleQuery.current && !postsInCircleQuery.isFetching}
    {#if postsInCircleQuery.current.length > 0}
      <WindowVirtualizer data={postsInCircleQuery.current} getKey={(post) => post.id} overscan={2}>
        {#snippet children(post, index)}
          <MessageBoardPostPreview
            {post}
            teamSlug={data.slug}
            isLastPost={index === postsInCircleQuery.current.length - 1}
          />
        {/snippet}
      </WindowVirtualizer>
    {:else}
      <MessageBoardEmptyState />
    {/if}
  {/if}
  {#if postsInCircleQuery.isFetching}
    <div class="flex flex-col gap-4">
      {#each Array(2) as _, i (i)}
        <Skeleton class="h-64 w-full" />
      {/each}
    </div>
  {/if}
</div>
