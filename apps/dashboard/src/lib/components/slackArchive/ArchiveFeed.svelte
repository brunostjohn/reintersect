<script lang="ts">
  import type { ArchiveMessage } from "./archiveGrouping";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { getSlackArchivePageQuery, queries, SLACK_ARCHIVE_PAGE_SIZE } from "@reintersect/zero";
  import { type GetPageQuery, type GetSingleQuery, ZeroVirtualList } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveRowSkeleton from "./ArchiveRowSkeleton.svelte";
  import { provideArchiveExpansion } from "./archiveExpansion.svelte";

  interface ArchiveStartRow {
    id: string;
    createdAt: number;
  }

  interface Props {
    circleSlug: string;
    slackChannelIds: ReadonlyArray<string> | undefined;
    showChannel: boolean;
    getScrollElement: () => HTMLElement | null;
    viewportInsetTop?: number;
  }

  const {
    circleSlug,
    slackChannelIds,
    showChannel,
    getScrollElement,
    viewportInsetTop = 0,
  }: Props = $props();

  let endSpacerHeight = $state(0);

  provideArchiveExpansion();

  const permalink = usePermalinkHash(() => "message");

  const toStartRow = ({ id, createdAt }: ArchiveMessage): ArchiveStartRow => ({ id, createdAt });

  const getPageQuery: GetPageQuery<ArchiveMessage, ArchiveStartRow> = ({ limit, start, dir }) => ({
    query: getSlackArchivePageQuery({ circleSlug, slackChannelIds, dir, limit, start }),
    options: { ttl: "1m" },
  });

  const getSingleQuery: GetSingleQuery<ArchiveMessage> = ({ id }) => ({
    query: queries.slackArchive.messageById({ circleSlug, id }),
    options: { ttl: "1m" },
  });
</script>

<div aria-hidden="true" class="h-5"></div>
<ZeroVirtualList
  {getScrollElement}
  listDir="forward"
  initialAnchor="end"
  historyKey={`slack-archive-${circleSlug}`}
  listContextParams={{ circleSlug, channels: slackChannelIds?.join(",") ?? "" }}
  {getSingleQuery}
  {getPageQuery}
  {toStartRow}
  getRowKey={({ id }) => id}
  permalinkID={permalink.id}
  pageSize={SLACK_ARCHIVE_PAGE_SIZE}
  itemSize={96}
  {viewportInsetTop}
  viewportInsetBottom={endSpacerHeight}
>
  {#snippet children(message, _index, previous)}
    <ArchiveMessageRow {message} {previous} {circleSlug} {showChannel} />
  {/snippet}

  {#snippet listSkeleton()}
    {#each Array(4) as _, index (index)}
      <ArchiveRowSkeleton />
    {/each}
  {/snippet}

  {#snippet edgeIndicator()}
    <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
  {/snippet}

  {#snippet permalinkNotFound()}
    <p class="p-8 text-center text-[13px] text-muted-foreground">
      {m.slack_archive_feed_permalink_missing()}
    </p>
  {/snippet}

  {#snippet empty()}
    <p class="p-8 text-center text-[13px] text-muted-foreground">
      {m.slack_archive_feed_empty()}
    </p>
  {/snippet}

  {#snippet error()}
    <p class="p-8 text-center text-[13px] text-muted-foreground">
      {m.slack_archive_feed_error()}
    </p>
  {/snippet}
</ZeroVirtualList>
<div
  aria-hidden="true"
  class="h-[calc(2rem+env(safe-area-inset-bottom))]"
  bind:clientHeight={endSpacerHeight}
></div>
