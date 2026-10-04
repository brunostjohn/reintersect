<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import type { ArchiveMessage } from "./archiveGrouping";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { getChatArchivePageQuery, queries, SLACK_ARCHIVE_PAGE_SIZE } from "@reintersect/zero";
  import {
    type GetPageQuery,
    type GetSingleQuery,
    ZeroVirtualList,
    type ZeroVirtualListController,
  } from "$lib/components/zero";
  import { usePermalinkHash } from "$lib/hooks";
  import ArchiveMessageRow from "./ArchiveMessageRow.svelte";
  import ArchiveRowSkeleton from "./ArchiveRowSkeleton.svelte";
  import { provideArchiveExpansion } from "./archiveExpansion.svelte";
  import { provideArchiveMessageIndex } from "./archiveMessageIndex.svelte";

  interface ArchiveStartRow {
    id: string;
    createdAt: number;
  }

  interface Props {
    circleSlug: string;
    provider: ChatImportProvider;
    sourceChannelIds: ReadonlyArray<string> | undefined;
    showChannel: boolean;
    getScrollElement: () => HTMLElement | null;
    viewportInsetTop?: number;
  }

  const {
    circleSlug,
    provider,
    sourceChannelIds,
    showChannel,
    getScrollElement,
    viewportInsetTop = 0,
  }: Props = $props();

  let endSpacerHeight = $state(0);
  let retryEpoch = $state(0);
  let controller = $state.raw<ZeroVirtualListController<ArchiveMessage, ArchiveStartRow>>();

  provideArchiveExpansion();
  provideArchiveMessageIndex(() => controller?.loadedRows ?? []);

  const permalink = usePermalinkHash(() => "message");

  const toStartRow = ({ id, createdAt }: ArchiveMessage): ArchiveStartRow => ({ id, createdAt });

  const getPageQuery: GetPageQuery<ArchiveMessage, ArchiveStartRow> = ({ limit, start, dir }) => ({
    query: getChatArchivePageQuery({ circleSlug, provider, sourceChannelIds, dir, limit, start }),
    options: { ttl: "1m" },
  });

  const getSingleQuery: GetSingleQuery<ArchiveMessage> = ({ id }) => ({
    query: queries.chatArchive.messageById({ circleSlug, id }),
    options: { ttl: "1m" },
  });
</script>

<div aria-hidden="true" class="h-5"></div>
<ZeroVirtualList
  bind:controller
  {getScrollElement}
  listDir="forward"
  initialAnchor="end"
  historyKey={`${provider}-archive-${circleSlug}`}
  listContextParams={{
    circleSlug,
    provider,
    channels: sourceChannelIds?.join(",") ?? "",
    retryEpoch,
  }}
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
    <ArchiveMessageRow {message} {previous} {circleSlug} {provider} {showChannel} />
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
      {m.chat_archive_feed_permalink_missing()}
    </p>
  {/snippet}

  {#snippet empty()}
    <p class="p-8 text-center text-[13px] text-muted-foreground">
      {m.chat_archive_feed_empty()}
    </p>
  {/snippet}

  {#snippet error()}
    <div class="flex flex-col items-center gap-3 p-8 text-center">
      <p class="text-pretty text-[13px] text-muted-foreground" role="alert">
        {m.chat_archive_feed_error()}
      </p>
      <Button type="button" size="sm" variant="outline" onclick={() => (retryEpoch += 1)}>
        {m.common_actions_try_again()}
      </Button>
    </div>
  {/snippet}
</ZeroVirtualList>
<div
  aria-hidden="true"
  class="h-[calc(2rem+env(safe-area-inset-bottom))]"
  bind:clientHeight={endSpacerHeight}
></div>
