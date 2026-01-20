<script lang="ts">
  import { Skeleton } from "@reintersect/ui";
  import type { PageProps } from "./$types";
  import { NewPost, MessageBoardEmptyState, MessageBoardPostPreview } from "$lib/components/teams";
  import { useTitle } from "$lib/hooks";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";
  import { Virtualizer, type VirtualizerHandle } from "virtua/svelte";
  import { useResizeObserver } from "runed";
  import { onMount } from "svelte";

  const { data }: PageProps = $props();

  const postsInCircleQuery = useZeroQuery((ctx) =>
    queries.circles.postsInCircle({ memberId: ctx.memberId, circleSlug: data.slug })
  );
  $inspect(postsInCircleQuery.current);

  const teamQuery = useZeroQuery((ctx) =>
    queries.circles.thisCircle({ memberId: ctx.memberId, orgId: ctx.orgId, circleSlug: data.slug })
  );

  useTitle((titleStore) => {
    if (teamQuery.current?.emoji && teamQuery.current?.name) {
      titleStore.title = `${teamQuery.current?.emoji}${teamQuery.current?.name} | Reintersect`;
    }
  });

  let teamWrapper = $state<HTMLElement | undefined>(
    document.getElementById("team-wrapper") as HTMLElement
  );
  let mainContent = $state<HTMLElement | undefined>(
    document.getElementById("main-content") as HTMLElement
  );
  let list = $state<VirtualizerHandle | null>(null);
  // we just need this for init
  // svelte-ignore state_referenced_locally
  let teamWrapperHeight = $state(teamWrapper?.clientHeight ?? 0);
  const marginHeight = $derived(Math.max(0, teamWrapperHeight - (list?.getScrollSize() ?? 0)));

  onMount(() => {
    teamWrapper = document.getElementById("team-wrapper") as HTMLElement;
    mainContent = document.getElementById("main-content") as HTMLElement;

    teamWrapperHeight = teamWrapper?.clientHeight ?? 0;
  });

  useResizeObserver(
    () => teamWrapper,
    ([entry]) => {
      teamWrapperHeight = entry.contentRect.height;
    }
  );
</script>

<NewPost teamName={teamQuery.current?.name} teamSlug={data.slug} />
<div class="mt-8 flex flex-col">
  {#if postsInCircleQuery.current}
    {#if postsInCircleQuery.current.length > 0}
      <Virtualizer
        data={postsInCircleQuery.current}
        overscan={2}
        getKey={(post) => post?.id}
        startMargin={marginHeight}
        scrollRef={mainContent}
        bind:this={list}
      >
        {#snippet children(post, index)}
          {#if post}
            <MessageBoardPostPreview
              {post}
              teamSlug={data.slug}
              isLastPost={index === postsInCircleQuery.current.length - 1}
            />
          {/if}
        {/snippet}
      </Virtualizer>
    {:else}
      <MessageBoardEmptyState />
    {/if}
  {/if}
  {#if !postsInCircleQuery.current}
    <div class="flex flex-col gap-4">
      {#each Array(2) as _, i (i)}
        <Skeleton class="h-64 w-full" />
      {/each}
    </div>
  {/if}
</div>
