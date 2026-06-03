<script lang="ts">
  import type { PageProps } from "./$types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { queries } from "@reintersect/backend/zero";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import {
    MessageBoardEmptyState,
    MessageBoardPostPreview,
    NewPost,
    PostPreviewSkeleton,
  } from "$lib/components/teams";
  import { useZeroQuery, ZeroVirtualizer } from "$lib/components/zero";
  import { useNotificationRead, useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const teamQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  useNotificationRead(() =>
    teamQuery.current?.id ? NotificationKeys.team(teamQuery.current.id) : undefined,
  );

  useTitle((titleStore) => {
    if (teamQuery.current?.emoji && teamQuery.current?.name) {
      titleStore.title = `${teamQuery.current?.emoji}${teamQuery.current?.name} | Reintersect`;
    }
  });
</script>

<NewPost teamName={teamQuery.current?.name} teamId={teamQuery.current?.id} />

<div class="flex flex-col md:mt-6">
  <ZeroVirtualizer
    scrollRef="mainContent"
    getSingleQuery={(id) => queries.circles.postById({ circleSlug: data.slug, id })}
    toStartRow={(row) => row}
    getPageQuery={(limit, start, dir) =>
      queries.circles.postsInCircle({
        circleSlug: data.slug,
        limit,
        start,
        dir,
      })}
    getRowKey={({ id }) => id}
    itemSize={240}
  >
    {#snippet children(item)}
      <MessageBoardPostPreview post={item} teamSlug={data.slug} />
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
