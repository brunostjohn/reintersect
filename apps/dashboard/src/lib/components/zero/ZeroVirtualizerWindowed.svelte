<script lang="ts" generics="TRow, TStartRow">
  import type { ZeroVirtualizerProps } from "$lib/components/zero/ZeroVirtualizer.svelte";
  import {
    createHistoryScrollState,
    createZeroVirtualizer,
    type GetPageQuery,
    type GetSingleQuery,
    rowAttributes,
  } from "@reintersect/zero-virtual-svelte";
  import { Duration } from "effect";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  const {
    toStartRow,
    getPageQuery: getPageQueryProp,
    getSingleQuery: getSingleQueryProp,
    getRowKey,
    scrollRef: scrollRefProp,
    basePageSize = 20,
    dir = "backward",
    children: childrenProp,
    empty,
    beforeItems,
    class: className,
    itemSize,
    totalCount,
    delayLoaders = Duration.millis(800),
    skeleton,
    loadingFirstItems,
    loadingMoreItems,
    historyKey,
    permalinkID,
    listContextParams,
  }: Omit<ZeroVirtualizerProps<TRow, TStartRow>, "reverse" | "ref" | "containerRef"> = $props();

  const DEFAULT_ROW_ESTIMATE_PX = 40;

  const duration = $derived(Duration.toMillis(delayLoaders));

  let scrollEl = $state<HTMLElement | null>(null);
  let containerEl = $state<HTMLElement | null>(null);
  $effect(() => {
    scrollEl =
      scrollRefProp === "mainContent"
        ? document.getElementById("main-content")
        : (scrollRefProp ?? null);
  });

  const getScrollElement = () => scrollEl ?? containerEl;
  const estimateSize = () => itemSize ?? DEFAULT_ROW_ESTIMATE_PX;

  const listContextMemo: { json: string; value: unknown } = { json: "", value: undefined };
  const listContext = $derived.by(() => {
    const next = listContextParams ?? null;
    const json = JSON.stringify(next);
    if (json === listContextMemo.json) return listContextMemo.value;
    listContextMemo.json = json;
    listContextMemo.value = next;
    return next;
  });

  const hasNavigationAPI = typeof globalThis !== "undefined" && "navigation" in globalThis;
  // svelte-ignore state_referenced_locally
  const [historyState, onScrollStateChange] = hasNavigationAPI
    ? createHistoryScrollState<TStartRow>(historyKey)
    : [null, undefined];

  const flipDir = (d: "forward" | "backward") => (d === "forward" ? "backward" : "forward");
  const queryOptions = (settled: boolean) => ({ ttl: settled ? "5m" : "none" }) as const;
  const getPageQuery: GetPageQuery<TRow, TStartRow> = ({
    limit,
    start,
    dir: pageDir,
    settled,
  }) => ({
    query: getPageQueryProp(limit, start, pageDir === "forward" ? dir : flipDir(dir)),
    options: queryOptions(settled),
  });
  const getSingleQuery: GetSingleQuery<TRow> = ({ id, settled }) => ({
    query: getSingleQueryProp(id),
    options: queryOptions(settled),
  });

  const virtualizer = createZeroVirtualizer<unknown, TRow, TStartRow>(() => ({
    listContextParams: listContext,
    getScrollElement,
    estimateSize,
    getRowKey,
    toStartRow,
    getPageQuery,
    getSingleQuery,
    minPageSize: Math.max(basePageSize, 50),
    count: totalCount,
    permalinkID,
    scrollState: historyState?.current ?? null,
    onScrollStateChange,
  }));

  const snapshot = $derived(virtualizer.current);
  const loadedRows = $derived(
    snapshot.items.flatMap((item) => (item.row === undefined ? [] : [item.row])),
  );
  const detailsType = $derived(snapshot.complete ? ("complete" as const) : ("unknown" as const));
  const details = $derived({ type: detailsType });

  export const getItems = () => loadedRows;

  export const getDetails = () => details;

  export const getTotalItems = () => loadedRows.length;

  let hasCompletedOnce = $state(false);
  $effect(() => {
    if (snapshot.complete) hasCompletedOnce = true;
  });

  const hasRows = $derived(snapshot.items.length > 0);
  const isLoadingFirstItems = $derived(!snapshot.complete && hasRows && !hasCompletedOnce);
  const isLoadingMoreItems = $derived(!snapshot.complete && hasRows && hasCompletedOnce);
</script>

{#if hasRows}
  <div bind:this={containerEl} class={className}>
    {@render beforeItems?.()}
    {#if isLoadingFirstItems}
      <StaggeredShow delay={duration}>{@render loadingFirstItems?.()}</StaggeredShow>
    {/if}
    <div>
      <div style:height="{snapshot.spaceBefore}px"></div>
      {#each snapshot.items as item, itemIndex (item.key)}
        <div {...rowAttributes(item.index, item.key)}>
          {#if item.row === undefined}
            <div style:height="{estimateSize()}px" class="px-2 py-1">
              <div class="h-full animate-pulse rounded-md bg-muted/50"></div>
            </div>
          {:else}
            {@render childrenProp(
              item.row as unknown as TStartRow,
              item.index,
              snapshot.items[itemIndex - 1]?.row as TStartRow | undefined,
              snapshot.items[itemIndex + 1]?.row as TStartRow | undefined
            )}
          {/if}
        </div>
      {/each}
      <div style:height="{snapshot.spaceAfter}px"></div>
    </div>
    {#if isLoadingMoreItems}
      <StaggeredShow delay={duration}>{@render loadingMoreItems?.()}</StaggeredShow>
    {/if}
  </div>
{:else if !snapshot.complete}
  <StaggeredShow delay={duration}>{@render skeleton?.()}</StaggeredShow>
{:else if snapshot.rowsEmpty}
  {@render empty?.()}
{/if}
