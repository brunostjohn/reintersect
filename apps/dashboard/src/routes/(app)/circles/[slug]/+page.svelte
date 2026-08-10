<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PageProps } from "./$types";
  import { decodeUlidTime, ULID_LENGTH } from "@reintersect/database/ulid";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import {
    CIRCLE_FEED_PAGE_SIZE,
    getCircleFeedCursorPageQuery,
    getCircleFeedPageQuery,
    queries,
  } from "@reintersect/zero";
  import { interpolateUlidStartRow, type UlidStartRow } from "@reintersect/zero/helpers";
  import {
    MessageBoardEmptyState,
    MessageBoardPostPreview,
    NewPost,
    PostPreviewSkeleton,
  } from "$lib/components/teams";
  import { useZeroQuery, ZeroVirtualizer, type ZeroVirtualizerStore } from "$lib/components/zero";
  import { useNotificationRead, usePermalinkHash, useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  type FeedEvent = NonNullable<QueryResultType<typeof queries.events.circleFeed>>[number];

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();
  const permalink = usePermalinkHash(() => "conversation");

  const circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: data.slug }));

  const heldCircle = { slug: "", teamId: null as string | null, eventCount: 0 };
  const teamId = $derived.by(() => {
    if (heldCircle.slug !== data.slug) {
      heldCircle.slug = data.slug;
      heldCircle.teamId = null;
      heldCircle.eventCount = 0;
    }
    const id = circleQuery.current?.id;
    if (id !== undefined) heldCircle.teamId = id;
    return heldCircle.teamId;
  });
  const eventCount = $derived.by(() => {
    const count = teamId === null ? undefined : circleQuery.current?.eventCount;
    if (count !== undefined) heldCircle.eventCount = count;
    return heldCircle.eventCount;
  });

  let virtualizer = $state.raw<ZeroVirtualizerStore<unknown, FeedEvent, UlidStartRow>>();

  const estimateStartRowAt = (index: number) => {
    const items = virtualizer?.items ?? [];
    const shallowest = items.find((item) => item.row !== undefined);
    const deepest = items.findLast((item) => item.row !== undefined);
    if (
      shallowest?.row === undefined ||
      deepest?.row === undefined ||
      deepest.index <= shallowest.index
    ) {
      return null;
    }

    const newestMs = decodeUlidTime(shallowest.row.sortPath.slice(0, ULID_LENGTH));
    const oldestMs = decodeUlidTime(deepest.row.sortPath.slice(0, ULID_LENGTH));
    const perRowMs = Math.max(1, (newestMs - oldestMs) / (deepest.index - shallowest.index));
    const firstRowMs = newestMs + shallowest.index * perRowMs;
    return interpolateUlidStartRow({
      index,
      count: eventCount,
      firstRowMs,
      lastRowMs: firstRowMs - perRowMs * eventCount,
    });
  };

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
    bind:virtualizer
    getScrollElement={() => appShell.mainContent}
    historyKey={`circle-${data.slug}`}
    scrollState={permalink.id === null ? undefined : null}
    permalinkID={permalink.id}
    listContextParams={{ teamId }}
    getSingleQuery={({ id }) => ({
      query: queries.events.circleEventByPostId({ teamId: teamId ?? "", postId: id }),
      options: { enabled: teamId !== null, ttl: "1m" },
    })}
    toStartRow={(row) => ({ id: row.id, sortPath: row.sortPath })}
    {estimateStartRowAt}
    getPageQuery={({ limit, start, dir }) => ({
      query: getCircleFeedPageQuery({ teamId: teamId ?? "", limit, start, dir }),
      options: { enabled: teamId !== null, ttl: "1m" },
    })}
    getCursorPageQuery={({ limit, start, dir }) => ({
      query: getCircleFeedCursorPageQuery({ teamId: teamId ?? "", limit, start, dir }),
      options: { enabled: teamId !== null, ttl: "1m" },
    })}
    getRowKey={(row) => row.postId ?? row.id}
    count={eventCount || undefined}
    minPageSize={CIRCLE_FEED_PAGE_SIZE}
    itemSize={340}
    class="spacer-tiles-feed py-2"
  >
    {#snippet children(item)}
      {#if item.post}
        <MessageBoardPostPreview post={item.post} teamSlug={data.slug} />
      {:else}
        <PostPreviewSkeleton />
      {/if}
    {/snippet}

    {#snippet placeholder()}
      <PostPreviewSkeleton />
    {/snippet}

    {#snippet skeleton()}
      {#each Array(3) as _, i (i)}
        <PostPreviewSkeleton />
      {/each}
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
  </ZeroVirtualizer>
</div>
