<script module lang="ts">
  const RESTING_RUNWAY_PX = 800;
</script>

<script lang="ts">
  import type { CircleChatLinkRow } from "@reintersect/zero";
  import type { FilesFeed } from "./filesFeed.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { provideFacehashDetail } from "@reintersect/facehash";
  import { Skeleton } from "@reintersect/ui";
  import { CIRCLE_LINKS_PAGE_SIZE, getCircleChatLinksPageQuery, queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import ViewLoadError from "$lib/components/circleChat/board/ViewLoadError.svelte";
  import { ZeroVirtualList, type ZeroVirtualListController } from "$lib/components/zero";
  import FilesEmpty from "./FilesEmpty.svelte";
  import FilesHeading from "./FilesHeading.svelte";
  import FilesPinnedHeading from "./FilesPinnedHeading.svelte";
  import FilesSkeleton from "./FilesSkeleton.svelte";
  import { filesGroupOf, groupStart } from "./filesGroups";
  import { LINKS_ITEM_SIZE, linkEstimate, rowEstimates } from "./filesRows";
  import LinkRow from "./LinkRow.svelte";
  import { linkItem, linkShare } from "./linksModel";
  import { usePinnedHeading } from "./pinnedHeading.svelte";

  type LinkCursor = Pick<CircleChatLinkRow, "id" | "createdAt">;

  interface Props {
    files: FilesFeed;
    expanded: ReadonlySet<string>;
    controller?: ZeroVirtualListController<CircleChatLinkRow, LinkCursor>;
    getScrollElement: () => HTMLElement | null;
    hrefFor: (postId: string) => string;
    ontoggle: (linkId: string) => void;
  }

  let {
    files,
    expanded,
    controller = $bindable(),
    getScrollElement,
    hrefFor,
    ontoggle,
  }: Props = $props();

  provideFacehashDetail("light");

  let pinnedHeight = $state(0);
  let retryEpoch = $state(0);

  const groupOptions = $derived({ grouping: files.grouping, now: files.now });
  const loaded = $derived(
    Array.map(controller?.loadedRows ?? [], (row) => ({
      key: row.id,
      item: linkItem(row, files.context),
      group: filesGroupOf(linkShare(row, files.context.viewerId), groupOptions),
    })),
  );
  const estimates = $derived(
    rowEstimates({
      rows: loaded,
      provenStart: controller?.provenStart ?? false,
      provenEnd: controller?.provenEnd ?? false,
      sizeOf: (item) =>
        Option.match(item, {
          onNone: () => LINKS_ITEM_SIZE,
          onSome: (link) => linkEstimate({ item: link, expanded: expanded.has(link.id) }),
        }),
    }),
  );
  const pinned = usePinnedHeading({
    list: () => controller,
    rows: () => loaded,
    keyOf: (row: CircleChatLinkRow) => row.id,
    height: () => pinnedHeight,
  });

  const groupOf = (row: CircleChatLinkRow | null | undefined) =>
    row == null ? row : filesGroupOf(linkShare(row, files.context.viewerId), groupOptions);

  const estimateRowSize = (row: CircleChatLinkRow) =>
    untrack(() => estimates.get(row.id)) ?? LINKS_ITEM_SIZE;
</script>

<div class="flex w-full flex-1 flex-col" data-files-list="">
  <FilesPinnedHeading
    pinned={pinned.current}
    now={files.now}
    {hrefFor}
    bind:height={pinnedHeight}
  />

  <ZeroVirtualList
    bind:controller
    {getScrollElement}
    listContextParams={{ ...files.linkArgs, retryEpoch }}
    getSingleQuery={({ id }) => ({
      query: queries.circleChatLinks.link({ teamId: files.teamId, id }),
      options: { ttl: "1m" },
    })}
    toStartRow={({ id, createdAt }) => ({ id, createdAt })}
    getPageQuery={({ limit, start, dir, inclusive }) => ({
      query: getCircleChatLinksPageQuery({ ...files.linkArgs, dir, limit, start, inclusive }),
      options: { ttl: "1m" },
    })}
    getRowKey={({ id }) => id}
    pageSize={CIRCLE_LINKS_PAGE_SIZE}
    itemSize={LINKS_ITEM_SIZE}
    {estimateRowSize}
    overscan={Math.ceil(RESTING_RUNWAY_PX / LINKS_ITEM_SIZE)}
  >
    {#snippet children(row, _index, previous)}
      {@const item = linkItem(row, files.context)}
      {@const group = filesGroupOf(linkShare(row, files.context.viewerId), groupOptions)}
      {@const start = groupStart(group, groupOf(previous))}

      <div data-files-group={group.key}>
        {#if start.starts}
          <div class={start.first ? undefined : "pt-3"}>
            <FilesHeading {group} now={files.now} {hrefFor} />
          </div>
        {/if}

        <div class="-mx-2">
          {#if Option.isSome(item)}
            <LinkRow
              item={item.value}
              teamSlug={files.teamSlug}
              {hrefFor}
              showSharer={files.grouping !== "person"}
              showPlace={files.grouping !== "conversation"}
              expanded={expanded.has(item.value.id)}
              {ontoggle}
            />
          {:else}
            <div class="flex items-center gap-3 px-2 py-2" aria-hidden="true">
              <Skeleton class="mx-0.5 size-4 shrink-0 rounded-[3px]" />
              <div class="flex h-5 min-w-0 flex-1 items-center">
                <Skeleton class="h-3.5 w-48" />
              </div>
              <Skeleton class="size-7 shrink-0 rounded-full" />
            </div>
          {/if}
        </div>
      </div>
    {/snippet}

    {#snippet listSkeleton()}
      <FilesSkeleton type="links" />
    {/snippet}

    {#snippet edgeIndicator()}
      <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
    {/snippet}

    {#snippet empty()}
      <FilesEmpty links filtered={files.filtered} onclear={files.clearFilters} />
    {/snippet}

    {#snippet error(_error)}
      <ViewLoadError
        class="flex-1"
        message={m.circle_chat_views_files_links_load_failed()}
        onretry={() => (retryEpoch += 1)}
      />
    {/snippet}
  </ZeroVirtualList>
</div>
