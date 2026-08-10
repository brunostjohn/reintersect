<script lang="ts" generics="TRow, TStartRow">
  import type { QueryErrorDetails } from "@reintersect/database/zero";
  import type { ZeroVirtualizerProps } from "$lib/components/zero/ZeroVirtualizer.svelte";
  import { useZeroQuery } from "@reintersect/zero-svelte";
  import { Duration } from "effect";
  import { useResizeObserver, watch } from "runed";
  import { tick } from "svelte";
  import { Virtualizer } from "virtua/svelte";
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
  }: Omit<
    ZeroVirtualizerProps<TRow, TStartRow>,
    "reverse" | "listContextParams" | "historyKey" | "permalinkID"
  > = $props();

  const duration = $derived(Duration.toMillis(delayLoaders));

  let scrollRef = $state<HTMLElement | null>(null);
  $effect(() => {
    if (scrollRefProp === "mainContent") {
      scrollRef = document.getElementById("main-content") as HTMLElement;
    } else {
      scrollRef = scrollRefProp as HTMLElement;
    }
  });

  let additionalPagesFetched = $state(0);

  const requestedItems = $derived(basePageSize + additionalPagesFetched * pageSize);
  const totalItems = $derived(
    totalCount === undefined
      ? requestedItems
      : Math.min(requestedItems, Math.max(totalCount, basePageSize)),
  );

  export const getTotalItems = () => totalItems;

  const q = useZeroQuery(() => getPageQuery(totalItems, null, dir));

  export const getItems = () => q.current as TRow[];

  export const getDetails = () => q.details;

  const itemCount = $derived((q.current as TRow[])?.length ?? 0);
  const hasMoreItems = $derived(totalCount === undefined || itemCount < totalCount);
  const fetchAtItem = $derived(Math.floor(itemCount * (1 - loadMoreWhenScrolledByPercentage)));

  // svelte-ignore state_referenced_locally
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

    const index = ref.findItemIndex(offset);

    if (index <= fetchAtItem) {
      isPrepend = true;
      additionalPagesFetched++;
    }
  };

  watch([() => q.details?.type, () => itemCount, () => totalItems, () => ref], () => {
    if (!ref) return;
    if (q.details?.type !== "complete") return;
    if (!hasMoreItems || itemCount !== totalItems || itemCount === 0) return;
    if (ref.getScrollSize() > ref.getViewportSize()) return;

    isPrepend = true;
    additionalPagesFetched++;
  });

  watch.pre([() => isPrepend, () => q.details?.type], () => {
    if (q.details?.type === "complete" && isPrepend && itemCount === totalItems) {
      tick().then(() => (isPrepend = false));
    }
  });

  const data = $derived([...((q.current as TRow[]) ?? ([] as TRow[]))].reverse());

  const isFetchingFirstItems = $derived(totalItems === basePageSize && q.incompleteWithData);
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
    getKey={(row) => getRowKey(row as TRow)}
    {itemSize}
  >
    {#snippet children(item, index)}
      {@render childrenProp(
        item as unknown as TStartRow,
        index,
        (data as TRow[])?.[index + 1] as TStartRow | undefined,
        (data as TRow[])?.[index - 1] as TStartRow | undefined
      )}
    {/snippet}
  </Virtualizer>
{/snippet}

{#if !containerless && q.current && (q.current as TRow[])?.length > 0}
  <div bind:this={containerRef} class={className}>
    {@render beforeItems?.()}
    {#if hasMoreItems && q.loading}
      <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
    {/if}
    {@render virtualizer()}
    {#if isFetchingFirstItems}
      <StaggeredShow delay={duration}>{@render loadingFirstItems?.()}</StaggeredShow>
    {/if}
  </div>
{:else if containerless && q.current && (q.current as TRow[])?.length > 0}
  {@render beforeItems?.()}
  {#if hasMoreItems && q.loading}
    <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
  {/if}
  {@render virtualizer()}
  {#if isFetchingFirstItems}
    <StaggeredShow delay={duration}>{@render loadingFirstItems?.()}</StaggeredShow>
  {/if}
{:else if q.loading}
  <StaggeredShow delay={duration}>{@render skeleton?.()}</StaggeredShow>
{:else if q.error}
  {@render error?.(q.details as QueryErrorDetails)}
{:else if q.notFound}
  {@render empty?.()}
{/if}
