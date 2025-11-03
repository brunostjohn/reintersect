<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { NewPost, MessageBoardEmptyState, MessageBoardPostPreview } from "$lib/components/teams";
  import { useTitle } from "$lib/hooks";
  import { postsInCircle, thisCircle } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import { on } from "svelte/events";
  import { useResizeObserver } from "runed";

  const { data }: PageProps = $props();

  const postsInCircleQuery = useZeroQuery((auth) => postsInCircle(auth, data.slug));

  const teamQuery = useZeroQuery((auth) => thisCircle(auth, data.slug));

  useTitle((titleStore) => {
    if (teamQuery.current?.emoji && teamQuery.current?.name) {
      titleStore.title = `${teamQuery.current?.emoji}${teamQuery.current?.name} | Reintersect`;
    }
  });

  const teamWrapper = document.getElementById("team-wrapper") as HTMLElement;
  const mainContent = document.getElementById("main-content") as HTMLElement;
  let list = $state<VirtualizerHandle | null>(null);
  let teamWrapperHeight = $state(teamWrapper?.clientHeight);
  const marginHeight = $derived(teamWrapperHeight - (list?.getScrollSize() ?? 0));

  useResizeObserver(teamWrapper, ([entry]) => {
    teamWrapperHeight = entry.contentRect.height;
  });
</script>

<NewPost teamName={teamQuery.current?.name} teamSlug={data.slug} />
<div class="mt-8 flex flex-col">
  {#if postsInCircleQuery.current && !postsInCircleQuery.isFetching}
    {#if postsInCircleQuery.current.length > 0}
      <Virtualizer
        data={postsInCircleQuery.current}
        overscan={2}
        getKey={(post) => post.id}
        startMargin={marginHeight}
        scrollRef={mainContent}
        bind:this={list}
      >
        {#snippet children(post, index)}
          <MessageBoardPostPreview
            {post}
            teamSlug={data.slug}
            isLastPost={index === postsInCircleQuery.current.length - 1}
          />
        {/snippet}
      </Virtualizer>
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
