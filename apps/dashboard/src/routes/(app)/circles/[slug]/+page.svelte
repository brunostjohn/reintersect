<script lang="ts">
  import type { PageProps } from "./$types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { queries } from "@reintersect/zero";
  import {
    MessageBoardEmptyState,
    MessageBoardPostPreview,
    NewPost,
    PostPreviewSkeleton,
  } from "$lib/components/teams";
  import { useZeroQuery, ZeroVirtualizer } from "$lib/components/zero";
  import { useNotificationRead, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  useNotificationRead(() =>
    circleQuery.current?.id ? NotificationKeys.team(circleQuery.current.id) : undefined,
  );

  useTitle((titleStore) => {
    if (circleQuery.current?.emoji && circleQuery.current?.name) {
      titleStore.title = `${circleQuery.current?.emoji}${circleQuery.current?.name} | Reintersect`;
    }
  });
</script>

<NewPost circleName={circleQuery.current?.name} circleId={circleQuery.current?.id} />

<div class="flex flex-col md:mt-6">
  <ZeroVirtualizer
    scrollRef="mainContent"
    listContextParams={{ circleSlug: data.slug }}
    getSingleQuery={(id) => queries.events.circleEventById({ circleSlug: data.slug, id })}
    toStartRow={(row) => row}
    getPageQuery={(limit, start, dir) =>
      queries.events.circleFeed({
        circleSlug: data.slug,
        limit,
        start,
        dir,
      })}
    getRowKey={(row) => row.postId ?? row.id}
    totalCount={circleQuery.current?.eventCount}
    itemSize={240}
  >
    {#snippet children(item)}
      {#if item.post}
        <MessageBoardPostPreview post={item.post} teamSlug={data.slug} />
      {/if}
    {/snippet}

    {#snippet loadingMoreItems()}
      <div class="flex items-center justify-center gap-2 py-4 text-muted-foreground">
        <LoaderCircle class="size-5 animate-spin" />
      </div>
    {/snippet}

    {#snippet skeleton()}
      <div class="flex flex-col gap-4">
        {#each Array(2) as _, i (i)}
          <PostPreviewSkeleton />
        {/each}
      </div>
    {/snippet}

    {#snippet empty()}
      <MessageBoardEmptyState />
    {/snippet}

    {#snippet error(error)}
      <div>Error: {error.error}</div>
    {/snippet}
  </ZeroVirtualizer>
</div>
