<!--
@component
A virtualizer that uses Zero queries to fetch data.

To get it to be UX-friendly, you should use the {@link loadingFirstItems}, {@link loadingMoreItems}, {@link skeleton}, {@link empty}, and {@link error} snippets.

@prop scrollRef - The scrollable element to use for the virtualizer.
@prop containerRef - The container element to use for the virtualizer.
@prop children - The snippet to render for each item.
@prop toStartRow - The function to extract the start row data from a full row (for pagination anchoring).
@prop getPageQuery - The function to return a query for fetching a page of rows.
@prop getSingleQuery - The function to return a query for fetching a single row by ID.
@prop getRowKey - The function to extract a unique key from a row, used for stable item identification.
@prop pageSize - The number of items to fetch per page.
@prop loadMoreWhenScrolledByPercentage - The percentage of the list that should be scrolled to trigger the next page fetch.
@prop dir - The direction to fetch the next page in.
@prop disableScrollRefTracking - Whether to disable the scroll ref tracking.
@prop reverse - Whether to reverse the list.
@prop empty - The snippet to render when the list is empty.
@prop beforeItems - The snippet to render before the list.
@prop error - The snippet to render if the query returns an error.
@prop skeleton - The snippet to render when the query is incomplete and the list is empty.
@prop loadingFirstItems - The snippet to render when the first items are loading.
@prop loadingMoreItems - The snippet to render when the next items are loading.
@prop delayLoaders - The delay to use for stagerred loading.
@prop class - The class to apply to the virtualizer.
@prop basePageSize - The base page size to use for the virtualizer.
@prop containerless - Whether to render the virtualizer as a containerless component.
@prop ref - The ref to use for the virtualizer.

Example usage:
```svelte
  <ZeroVirtualizer
    scrollRef="mainContent"
    getSingleQuery={(id) =>
      queries.circles.postById({ memberId: ctx.memberId, circleSlug: data.slug, id })}
    toStartRow={(row) => row}
    getPageQuery={(limit, start, dir) =>
      queries.circles.postsInCircle({
        memberId: ctx.memberId,
        circleSlug: data.slug,
        limit,
        start,
        dir,
      })}
    getRowKey={({ id }) => id}
  >
    {#snippet children(item)}
      <MessageBoardPostPreview post={item} teamSlug={data.slug} />
    {/snippet}

    {#snippet loadingFirstItems()}
      <div>Loading first items...</div>
    {/snippet}

    {#snippet loadingMoreItems()}
      <div>Loading more items...</div>
    {/snippet}

    {#snippet skeleton()}
      <div>Skeleton...</div>
    {/snippet}

    {#snippet empty()}
      <div>Empty...</div>
    {/snippet}

    {#snippet error(error)}
      <div>Error: {error.error}</div>
    {/snippet}
  </ZeroVirtualizer>
```
-->

<script module lang="ts">
  import type { QueryErrorDetails, QueryResultDetails } from "@reintersect/database/zero";
  import type { Duration as DurationType } from "effect";
  import type { Snippet } from "svelte";
  import type { VirtualizerHandle, VirtualizerProps } from "virtua/svelte";
  import type { GetPageQuery, GetSingleQuery } from "$lib/hooks/useZeroVirtualizer/rows";

  export interface ZeroVirtualizerProps<TRow, TStartRow>
    extends Omit<VirtualizerProps<TStartRow>, "data" | "shifting" | "shift" | "scrollRef"> {
    ref?: VirtualizerHandle;
    containerRef?: HTMLDivElement;
    children: Snippet<
      [
        item: TStartRow,
        index: number,
        previousItem?: TStartRow | undefined,
        nextItem?: TStartRow | undefined,
      ]
    >;
    toStartRow: (row: TRow) => TStartRow;
    getPageQuery: GetPageQuery<TRow, TStartRow>;
    getSingleQuery: GetSingleQuery<TRow>;
    getRowKey: (row: TRow) => string;
    pageSize?: number;
    loadMoreWhenScrolledByPercentage?: number;
    dir?: "forward" | "backward";
    disableScrollRefTracking?: boolean;
    reverse?: boolean;
    loadingFirstItems?: Snippet;
    loadingMoreItems?: Snippet;
    empty?: Snippet;
    beforeItems?: Snippet;
    error?: Snippet<[QueryErrorDetails]>;
    skeleton?: Snippet;
    class?: string;
    basePageSize?: number;
    containerless?: boolean;
    scrollRef?: HTMLElement | "mainContent";
    delayLoaders?: DurationType.Duration;
    itemSize?: number;
    totalCount?: number;
    listContextParams?: unknown;
    historyKey?: string;
    permalinkID?: string | null;
  }

  interface ZeroVirtualizerImplHandle<TRow> {
    getItems: () => readonly TRow[] | undefined;
    getDetails: () => QueryResultDetails | { type: "complete" | "unknown" } | undefined;
    getTotalItems: () => number;
  }
</script>

<script lang="ts" generics="TRow, TStartRow">
  import ZeroVirtualizerReverse from "$lib/components/zero/ZeroVirtualizerReverse.svelte";
  import ZeroVirtualizerWindowed from "$lib/components/zero/ZeroVirtualizerWindowed.svelte";

  let {
    reverse = false,
    ref = $bindable(),
    containerRef = $bindable(),
    listContextParams,
    historyKey,
    permalinkID,
    ...rest
  }: ZeroVirtualizerProps<TRow, TStartRow> = $props();

  let impl = $state<ZeroVirtualizerImplHandle<TRow> | null>(null);

  export const getItems = () => impl?.getItems();

  export const getDetails = () => impl?.getDetails();

  export const getTotalItems = () => impl?.getTotalItems() ?? 0;
</script>

{#if reverse}
  <ZeroVirtualizerReverse bind:this={impl} bind:ref bind:containerRef {...rest} />
{:else}
  <ZeroVirtualizerWindowed
    bind:this={impl}
    {...rest}
    {listContextParams}
    {historyKey}
    {permalinkID}
  />
{/if}
