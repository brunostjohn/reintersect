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
  import type { QueryErrorDetails } from "@reintersect/database/zero";
  import type { Duration as DurationType } from "effect";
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
    /**
     * Function to extract the start row data from a full row (for pagination anchoring)
     */
    toStartRow: (row: TRow) => TStartRow;
    /**
     * Function that returns a query for fetching a page of rows
     */
    getPageQuery: GetPageQuery<TRow, TStartRow>;
    /**
     * Function that returns a query for fetching a single row by ID
     */
    getSingleQuery: GetSingleQuery<TRow>;
    /**
     * Function to extract a unique key from a row, used for stable item identification.
     */
    getRowKey: (row: TRow) => string;
    /**
     * The number of items to fetch per page.
     */
    pageSize?: number;
    /**
     * The percentage of the list that should be scrolled to trigger the next page fetch.
     */
    loadMoreWhenScrolledByPercentage?: number;
    /**
     * The direction to fetch the next page in.
     */
    dir?: "forward" | "backward";
    disableScrollRefTracking?: boolean;
    reverse?: boolean;
    /**
     * Snippet to render when the first items are loading. This is only shown if the query is incomplete and the list isn't empty.
     * This will be stagerred by {@link delayLoaders} to prevent visual jumps.
     */
    loadingFirstItems?: Snippet;
    /**
     * Snippet to render when the next items are loading. This is only shown if the query is incomplete and the next page is loading.
     * This will be stagerred by {@link delayLoaders} to prevent visual jumps.
     */
    loadingMoreItems?: Snippet;
    /**
     * Snippet to render when the list is empty. This is a 404.
     */
    empty?: Snippet;
    /**
     * Snippet to render before the list.
     */
    beforeItems?: Snippet;
    /**
     * Snippet to render if the query returns an error.
     */
    error?: Snippet<[QueryErrorDetails]>;
    /**
     * Snippet to render when the query is incomplete and the list is empty.
     * This will be stagerred by {@link delayLoaders} to prevent visual jumps.
     */
    skeleton?: Snippet;
    class?: string;
    /**
     * The base page size to use for the virtualizer.
     */
    basePageSize?: number;
    /**
     * Whether to render the virtualizer as a containerless component.
     */
    containerless?: boolean;
    /**
     * The scrollable element to use for the virtualizer.
     */
    scrollRef?: HTMLElement | "mainContent";
    /**
     * The delay to use for stagerred loading.
     */
    delayLoaders?: DurationType.Duration;
    /**
     * The base size of each item. This is used to calculate the initial number of items to render.
     */
    itemSize?: number;
    totalCount?: number;
  }
</script>

<script lang="ts" generics="TRow, TStartRow">
  import type { Snippet } from "svelte";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { Duration } from "effect";
  import { useResizeObserver, watch } from "runed";
  import { tick } from "svelte";
  import { Virtualizer, type VirtualizerHandle, type VirtualizerProps } from "virtua/svelte";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  let {
    ref = $bindable(),
    toStartRow,
    getPageQuery,
    getSingleQuery,
    getRowKey,
    scrollRef: scrollRefProp,
    containerRef = $bindable(),
    onscroll: onscrollProp,
    pageSize = 20,
    loadingMoreItems,
    dir = "backward",
    loadMoreWhenScrolledByPercentage = 0.75,
    children: childrenProp,
    disableScrollRefTracking = false,
    reverse = false,
    empty,
    beforeItems,
    class: className,
    basePageSize = 20,
    containerless = false,
    itemSize,
    totalCount,
    delayLoaders = Duration.millis(800),
    error,
    skeleton,
    loadingFirstItems,
    ...props
  }: ZeroVirtualizerProps<TRow, TStartRow> = $props();

  const duration = $derived(Duration.toMillis(delayLoaders));

  let scrollRef = $state<HTMLElement | null>(null);
  $effect(() => {
    if (scrollRefProp === "mainContent") {
      scrollRef = document.getElementById("main-content") as HTMLElement;
    } else {
      scrollRef = scrollRefProp as HTMLElement;
    }
  });

  const initialSize = $derived(basePageSize ?? pageSize);
  let additionalPagesFetched = $state(0);

  const requestedItems = $derived(initialSize + additionalPagesFetched * pageSize);
  const totalItems = $derived(
    totalCount === undefined
      ? requestedItems
      : Math.min(requestedItems, Math.max(totalCount, initialSize)),
  );

  export const getTotalItems = () => totalItems;

  const q = useZeroQuery(() => getPageQuery(totalItems, null, dir)!);

  export const getItems = () => q.current as TRow;

  export const getDetails = () => q.details;

  const itemCount = $derived((q.current as TRow[])?.length ?? 0);
  const hasMoreItems = $derived(totalCount === undefined || itemCount < totalCount);
  const fetchAtItem = $derived(
    reverse
      ? Math.floor(itemCount * (1 - loadMoreWhenScrolledByPercentage))
      : Math.ceil(itemCount * loadMoreWhenScrolledByPercentage),
  );

  // svelte-ignore state_referenced_locally this is set in a resize observer after the component is mounted
  let containerOffset = $state(
    (containerRef?.getBoundingClientRect().top ?? 0) + (scrollRef?.scrollTop ?? 0),
  );

  useResizeObserver(
    () => (disableScrollRefTracking ? undefined : containerRef),
    ([entry]) => {
      if (!entry) return;

      const t = entry.target as HTMLElement;
      const { top } = t.getBoundingClientRect();
      const scrollTop = scrollRef?.scrollTop ?? 0;

      containerOffset = top + scrollTop;
    },
  );

  let isPrepend = $state(false);

  const onscroll = (offset: number) => {
    onscrollProp?.(offset);

    if (!hasMoreItems) return;
    if (itemCount < totalItems) return;
    if (!ref) return;

    const index = ref.findItemIndex(reverse ? offset : offset + ref.getViewportSize());

    if (!reverse && index >= fetchAtItem) {
      additionalPagesFetched++;
    }

    if (reverse && index <= fetchAtItem) {
      isPrepend = true;
      additionalPagesFetched++;
    }
  };

  watch([() => q.details?.type, () => itemCount, () => totalItems, () => ref], () => {
    if (!ref) return;
    if (q.details?.type !== "complete") return;
    if (!hasMoreItems || itemCount !== totalItems || itemCount === 0) return;
    if (ref.getScrollSize() > ref.getViewportSize()) return;

    if (reverse) {
      isPrepend = true;
    }
    additionalPagesFetched++;
  });

  // do this synchronously to prevent visual jumps
  watch.pre([() => isPrepend, () => q.details?.type, () => reverse], () => {
    if (reverse && q.details?.type === "complete" && isPrepend && itemCount === totalItems) {
      // wait for pending state updates to be applied, then reset isPrepend
      tick().then(() => (isPrepend = false));
    }
  });

  const data = $derived(
    reverse
      ? [...((q.current as TRow[]) ?? ([] as TRow[]))].reverse()
      : ((q.current as TRow[]) ?? ([] as TRow[])),
  );

  const isFetchingFirstItems = $derived(totalItems === initialSize && q.incompleteWithData);
</script>

{#snippet virtualizer()}
  <Virtualizer
    bind:this={ref}
    {...props}
    scrollRef={scrollRef ?? undefined}
    {data}
    startMargin={disableScrollRefTracking ? undefined : containerOffset}
    {onscroll}
    shift={isPrepend}
    getKey={(data) => getRowKey(data as TRow)}
    {itemSize}
  >
    {#snippet children(item, index)}
      {@render childrenProp(
        item as unknown as TStartRow,
        index,
        (data as TRow[])?.[reverse ? index + 1 : index - 1] as TStartRow | undefined,
        (data as TRow[])?.[reverse ? index - 1 : index + 1] as TStartRow | undefined
      )}
    {/snippet}
  </Virtualizer>
{/snippet}

{#if !containerless && q.current && (q.current as TRow[])?.length > 0}
  <div bind:this={containerRef} class={className}>
    {@render beforeItems?.()}
    {#if !reverse && isFetchingFirstItems}
      <StaggeredShow delay={duration}> {@render loadingFirstItems?.()} </StaggeredShow>
    {/if}
    {#if reverse && hasMoreItems && q.loading && q.current && (q.current as TRow[])?.length > 0}
      <StaggeredShow delay={duration}> {@render loadingMoreItems?.()} </StaggeredShow>
    {/if}
    {@render virtualizer()}
    {#if !reverse && hasMoreItems && q.loading && q.current && (q.current as TRow[])?.length > 0}
      <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
    {/if}
    {#if reverse && isFetchingFirstItems}
      <StaggeredShow delay={duration}> {@render loadingFirstItems?.()} </StaggeredShow>
    {/if}
  </div>
{:else if containerless && q.current && (q.current as TRow[])?.length > 0}
  {@render beforeItems?.()}
  {#if !reverse && isFetchingFirstItems}
    <StaggeredShow delay={duration}> {@render loadingFirstItems?.()} </StaggeredShow>
  {/if}
  {#if reverse && hasMoreItems && q.loading && q.current && (q.current as TRow[])?.length > 0}
    <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
  {/if}
  {@render virtualizer()}
  {#if !reverse && hasMoreItems && q.loading && q.current && (q.current as TRow[])?.length > 0}
    <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
  {/if}
  {#if reverse && isFetchingFirstItems}
    <StaggeredShow delay={duration}> {@render loadingFirstItems?.()} </StaggeredShow>
  {/if}
{:else if q.loading}
  <StaggeredShow delay={duration}>{@render skeleton?.()}</StaggeredShow>
{:else if q.error}
  {@render error?.(q.details as QueryErrorDetails)}
{:else if q.notFound}
  {@render empty?.()}
{/if}
