<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PageProps } from "./$types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { getCircleFeedPageQuery, queries } from "@reintersect/zero";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import { provideCircleCalls } from "$lib/components/calls/circleCalls.svelte";
  import {
    MessageBoardEmptyState,
    MessageBoardPostPreview,
    NewPost,
    PostPreviewSkeleton,
  } from "$lib/components/teams";
  import AppStreamsRow from "$lib/components/teams/apps/AppStreamsRow.svelte";
  import { CircleCatchUpStrip } from "$lib/components/teams/catchUp";
  import ActivityPill from "$lib/components/ui/ActivityPill.svelte";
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
    useMemoryExtrasFeature,
    useNotificationRead,
    usePermalinkHash,
    useTitle,
  } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";

  type FeedEvent = NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number];

  interface FeedStartRow {
    activitySortPath: string;
    id: string;
  }

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();
  const pageSize = useCircleFeedPageSize();
  const permalink = usePermalinkHash(() => "conversation");
  const sort = "activity" as const;

  let feedController = $state.raw<ZeroVirtualListController<FeedEvent>>();

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));
  const circle = $derived(
    circleQuery.current?.slug === data.slug ? circleQuery.current : undefined,
  );
  const teamId = $derived(circle?.id ?? null);
  const meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: data.slug }));
  const visit = useCircleActivityVisit(() => circle);
  const memoryExtras = useMemoryExtrasFeature();
  provideCircleCalls(() => teamId);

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
      titleStore.title = m.circles_page_title({ emoji: circle.emoji, name: circle.name });
    }
  });
</script>

<NewPost circleName={circle?.name} circleId={circle?.id} />

{#if memoryExtras.current}
  <CircleCatchUpStrip
    circleId={circle?.id}
    circleSlug={data.slug}
    lastLookActivityId={visit.lastLookActivityId}
  />
{/if}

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
      <ActivityPill
        direction="above"
        label={m.circles_feed_show_new_activity()}
        onclick={showNewActivity}
      >
        {m.common_labels_new_activity()}
      </ActivityPill>
    </div>
  {/if}

  <AppStreamsRow
    {teamId}
    teamSlug={data.slug}
    myMembershipCreatedAt={meMemberQuery.current?.createdAt ?? null}
  />

  <ZeroVirtualList
    bind:controller={feedController}
    getScrollElement={() => appShell.mainContent}
    historyKey={`circle-${data.slug}`}
    permalinkID={permalink.id}
    listContextParams={{ teamId, sort }}
    {getSingleQuery}
    {toStartRow}
    {getPageQuery}
    {getRowKey}
    {shouldHoldLiveRow}
    {mergeHeldLiveRow}
    {pageSize}
    itemSize={340}
    class="py-2"
  >
    {#snippet children(item)}
      {#if item.post}
        <MessageBoardPostPreview
          lastLookActivityId={visit.lastLookActivityId}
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
        {m.circles_feed_permalink_not_found()}
      </p>
    {/snippet}

    {#snippet empty()}
      <MessageBoardEmptyState />
    {/snippet}

    {#snippet error(error)}
      <div>{m.circles_feed_error({ error: error.error ?? "" })}</div>
    {/snippet}
  </ZeroVirtualList>
</div>
