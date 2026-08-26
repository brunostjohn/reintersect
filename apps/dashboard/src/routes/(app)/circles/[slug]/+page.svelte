<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PageProps } from "./$types";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { CIRCLE_FEED_PAGE_SIZE, getCircleFeedPageQuery, queries } from "@reintersect/zero";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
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
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import {
    useCircleActivityVisit,
    useNotificationRead,
    usePermalinkHash,
    useTitle,
  } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  type FeedEvent = NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number];

  interface FeedStartRow {
    activitySortPath: string;
    id: string;
  }

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();
  const permalink = usePermalinkHash(() => "conversation");
  const sort = "activity" as const;

  let feedController = $state.raw<ZeroVirtualListController<FeedEvent>>();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
  const circle = $derived(
    circleQuery.current?.slug === data.slug ? circleQuery.current : undefined,
  );
  const teamId = $derived(circle?.id ?? null);
  const visit = useCircleActivityVisit(() => circle);

  const toStartRow = (event: FeedEvent): FeedStartRow => ({
    activitySortPath: event.activitySortPath ?? event.sortPath,
    id: event.id,
  });

  const getRowKey = (event: FeedEvent) => event.postId ?? event.id;

  const shouldHoldLiveRow = (current: FeedEvent | undefined, incoming: FeedEvent) =>
    incoming.activitySortPath !== null && incoming.activitySortPath !== current?.activitySortPath;

  const mergeHeldLiveRow = (current: FeedEvent, incoming: FeedEvent): FeedEvent => ({
    ...incoming,
    activitySortPath: current.activitySortPath,
  });

  const getPageQuery: GetPageQuery<FeedEvent, FeedStartRow> = ({ limit, start, dir }) => ({
    query: getCircleFeedPageQuery({
      teamId: teamId ?? "",
      sort,
      afterActivityId: visit.afterActivityId,
      limit,
      start,
      dir,
    }) as unknown as GetQueryReturnType<FeedEvent>,
    options: { enabled: teamId !== null && visit.ready, ttl: "1m" },
  });

  const getSingleQuery: GetSingleQuery<FeedEvent> = ({ id }) => ({
    query: queries.events.circleEventByPostId({
      teamId: teamId ?? "",
      postId: id,
      afterActivityId: visit.afterActivityId,
    }) as unknown as GetQueryReturnType<FeedEvent | undefined>,
    options: { enabled: teamId !== null && visit.ready, ttl: "1m" },
  });

  const showNewActivity = () => {
    const scroller = appShell.mainContent;
    if (!scroller) {
      feedController?.applyPendingStructuralChanges();
      return;
    }

    scroller.scrollTo({
      top: 0,
      behavior: prefersReducedMotion.current ? "auto" : "smooth",
    });
  };

  useNotificationRead(() => (circle?.id ? NotificationKeys.team(circle.id) : undefined));

  useTitle((titleStore) => {
    if (circle?.emoji && circle.name) {
      titleStore.title = `${circle.emoji}${circle.name} | Reintersect`;
    }
  });
</script>

<NewPost circleName={circle?.name} circleId={circle?.id} />

<div class="flex flex-col md:mt-6">
  {#if feedController?.hasPendingStructuralChanges}
    <div
      class="pointer-events-none sticky top-2 z-10 flex h-0 justify-center"
      in:fly={{
        y: -6,
        duration: prefersReducedMotion.current ? 0 : 150,
        easing: cubicOut,
      }}
    >
      <Button
        size="sm"
        class="pointer-events-auto h-8 rounded-full border border-brand-500 bg-brand-600 px-3 text-white shadow-md shadow-brand-950/20 transition-[background-color,box-shadow,transform] hover:bg-brand-700 hover:shadow-lg hover:shadow-brand-950/25 active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:transform-none"
        onclick={showNewActivity}
      >
        <ArrowUp class="size-3.5" />
        New activity
      </Button>
    </div>
  {/if}

  <ZeroVirtualList
    bind:controller={feedController}
    getScrollElement={() => appShell.mainContent}
    historyKey={`circle-${data.slug}`}
    permalinkID={permalink.id}
    listContextParams={{ teamId, sort, afterActivityId: visit.afterActivityId }}
    {getSingleQuery}
    {toStartRow}
    {getPageQuery}
    {getRowKey}
    {shouldHoldLiveRow}
    {mergeHeldLiveRow}
    pageSize={CIRCLE_FEED_PAGE_SIZE}
    itemSize={340}
    class="py-2"
  >
    {#snippet children(item)}
      {#if item.post}
        <MessageBoardPostPreview
          currentActivityId={item.activitySortPath}
          feedEventId={item.id}
          post={item.post}
          teamSlug={data.slug}
        />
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
