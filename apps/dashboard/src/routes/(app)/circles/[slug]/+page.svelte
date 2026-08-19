<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PageProps } from "./$types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { CIRCLE_FEED_PAGE_SIZE, getCircleFeedPageQuery, queries } from "@reintersect/zero";
  import {
    MessageBoardEmptyState,
    MessageBoardPostPreview,
    NewPost,
    PostPreviewSkeleton,
  } from "$lib/components/teams";
  import {
    type GetPageQuery,
    type GetQueryReturnType,
    type GetSingleQuery,
    useZeroQuery,
    ZeroVirtualList,
  } from "$lib/components/zero";
  import { useNotificationRead, usePermalinkHash, useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  type FeedEvent = NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number];

  interface FeedStartRow {
    id: string;
    sortPath: string;
  }

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();
  const permalink = usePermalinkHash(() => "conversation");

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  const heldCircle = { slug: "", teamId: null as string | null };
  const teamId = $derived.by(() => {
    if (heldCircle.slug !== data.slug) {
      heldCircle.slug = data.slug;
      heldCircle.teamId = null;
    }
    const id = circleQuery.current?.id;
    if (id !== undefined) heldCircle.teamId = id;
    return heldCircle.teamId;
  });
  const toStartRow = (event: FeedEvent): FeedStartRow => ({
    id: event.id,
    sortPath: event.sortPath,
  });

  const getRowKey = (event: FeedEvent) => event.postId ?? event.id;

  const getPageQuery: GetPageQuery<FeedEvent, FeedStartRow> = ({ limit, start, dir }) => ({
    query: getCircleFeedPageQuery({
      teamId: teamId ?? "",
      limit,
      start,
      dir,
    }) as unknown as GetQueryReturnType<FeedEvent>,
    options: { enabled: teamId !== null, ttl: "1m" },
  });

  const getSingleQuery: GetSingleQuery<FeedEvent> = ({ id }) => ({
    query: queries.events.circleEventByPostId({
      teamId: teamId ?? "",
      postId: id,
    }) as unknown as GetQueryReturnType<FeedEvent | undefined>,
    options: { enabled: teamId !== null, ttl: "1m" },
  });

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
  <ZeroVirtualList
    getScrollElement={() => appShell.mainContent}
    historyKey={`circle-${data.slug}`}
    permalinkID={permalink.id}
    listContextParams={{ teamId }}
    {getSingleQuery}
    {toStartRow}
    {getPageQuery}
    {getRowKey}
    pageSize={CIRCLE_FEED_PAGE_SIZE}
    itemSize={340}
    class="py-2"
  >
    {#snippet children(item)}
      {#if item.post}
        <MessageBoardPostPreview post={item.post} teamSlug={data.slug} />
      {:else}
        <PostPreviewSkeleton />
      {/if}
    {/snippet}

    {#snippet listSkeleton()}
      {#each Array(3) as _, i (i)}
        <PostPreviewSkeleton />
      {/each}
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet permalinkNotFound()}
      <p class="p-8 text-center text-muted-foreground">
        The linked conversation is no longer available.
      </p>
    {/snippet}

    {#snippet empty()}
      <MessageBoardEmptyState />
    {/snippet}

    {#snippet error(error)}
      <div>Error: {error.error}</div>
    {/snippet}
  </ZeroVirtualList>
</div>
