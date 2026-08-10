<script lang="ts" generics="TRow, TStartRow">
  import type { ZeroVirtualizerShellProps } from "./props";
  import { rowAttributes } from "@reintersect/zero-virtual/core";
  import DelayedShow from "./DelayedShow.svelte";
  import { MountPhase } from "./mountPhase.svelte";
  import { provideRowUpgrades } from "./rowUpgrades.svelte";
  import { provideRowVisibility, ROW_INTERACTIVE_OVERSCAN } from "./rowVisibility.svelte";
  import { ScrollCalm } from "./scrollCalm.svelte";
  import { provideScrollHover } from "./scrollHover.svelte";
  import { HistoryScrollState } from "./useHistoryScrollState.svelte";

  let {
    store,
    estimateSize,
    containerElement = $bindable(null),
    class: className,
    loaderDelayMs = 200,
    children,
    placeholder,
    beforeItems,
    skeleton,
    loadingFirstItems,
    loadingMoreItems,
    empty,
    permalinkNotFound,
    error,
    scrollState,
    historyKey,
    initialAnchor,
    listContextParams,
    permalinkID,
  }: ZeroVirtualizerShellProps<TRow, TStartRow> = $props();

  const scrollHover = provideScrollHover(() => store.scrollElement);
  const scrollCalm = new ScrollCalm({
    getElement: () => store.scrollElement,
    onScrollCancel: scrollHover.cancel,
    onScrollEnd: scrollHover.reconcile,
    onScrollStart: scrollHover.invalidate,
  });
  provideRowUpgrades(() => scrollCalm.calm);
  provideRowVisibility(ROW_INTERACTIVE_OVERSCAN, () =>
    store.scrollElement instanceof Element ? store.scrollElement : null,
  );

  $effect(() => {
    void store.loadedRows;
    scrollHover.refresh();
  });

  const history = new HistoryScrollState<TStartRow>(() => historyKey ?? "");
  const restoredOffset = () => {
    if (scrollState !== undefined) return scrollState?.scrollTop ?? null;
    if (historyKey === undefined) return null;
    return history.current?.scrollTop ?? null;
  };

  const mountPhase = new MountPhase({
    items: () => store.items,
    estimateSize: () => estimateSize,
    spaceBefore: () => store.spaceBefore,
    targetOffset: () => {
      const restored = restoredOffset();
      if (restored !== null) return restored;
      return initialAnchor === "end" ? Number.POSITIVE_INFINITY : 0;
    },
    viewportHeight: () => {
      const scroller = store.scrollElement;
      if (scroller instanceof Element && scroller.clientHeight > 0) return scroller.clientHeight;
      return typeof window === "undefined" ? 0 : window.innerHeight;
    },
    listContext: () => listContextParams ?? null,
    permalink: () => permalinkID,
  });

  let spacerBefore = $state<HTMLElement | null>(null);
  let spacerAfter = $state<HTMLElement | null>(null);

  $effect(() => {
    const spacers = [spacerBefore, spacerAfter].filter((el) => el !== null);
    if (spacers.length === 0) return;

    const scroller = store.scrollElement;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.toggleAttribute("data-zero-virtual-onscreen", entry.isIntersecting);
        }
      },
      { root: scroller instanceof Element ? scroller : null },
    );

    for (const spacer of spacers) observer.observe(spacer);

    return () => observer.disconnect();
  });

  let hasCompletedOnce = $state(false);
  $effect(() => {
    if (store.complete) hasCompletedOnce = true;
  });

  let missingPermalinkID = $state.raw<string | null>(null);
  $effect.pre(() => {
    if (permalinkID == null) {
      missingPermalinkID = null;
      return;
    }
    if (store.permalinkNotFound) missingPermalinkID = permalinkID;
  });

  let landedPermalinkID = $state.raw<string | null>(null);
  $effect.pre(() => {
    void permalinkID;
    landedPermalinkID = null;
  });
  $effect.pre(() => {
    if (permalinkID == null || store.permalinkAnchorID !== permalinkID) return;
    if (store.complete && store.items.length > 0) landedPermalinkID = permalinkID;
  });

  const permalinkMissing = $derived(permalinkID != null && missingPermalinkID === permalinkID);
  const permalinkPending = $derived(
    permalinkID != null &&
      !permalinkMissing &&
      store.permalinkAnchorID === permalinkID &&
      !store.complete &&
      landedPermalinkID !== permalinkID,
  );

  const hasRows = $derived(store.items.length > 0);
  const isLoadingFirstItems = $derived(!store.complete && hasRows && !hasCompletedOnce);
  const isLoadingMoreItems = $derived(!store.complete && hasRows && hasCompletedOnce);
</script>

<div bind:this={containerElement} class={className}>
  {#if permalinkMissing}
    {@render permalinkNotFound?.()}
  {/if}

  {#if store.error !== undefined && !hasRows}
    {@render error?.(store.error)}
  {:else if permalinkPending}
    {@render skeleton?.()}
  {:else if hasRows}
    {@render beforeItems?.()}
    {#if isLoadingFirstItems}
      <DelayedShow delayMs={loaderDelayMs}>{@render loadingFirstItems?.()}</DelayedShow>
    {/if}
    <div>
      <div
        bind:this={spacerBefore}
        data-zero-virtual-spacer="before"
        aria-hidden="true"
        style:height="{store.spaceBefore}px"
        style:--zero-virtual-row-height="{estimateSize(Math.max(0, store.items[0]?.index ?? 0))}px"
      >
        <div data-zero-virtual-spacer-fill=""></div>
      </div>
      {#each store.items as item (item.key)}
        {@const row = mountPhase.mounted(item.index) ? store.rowAt(item.index) : undefined}
        <div
          {...rowAttributes(item.index, item.key)}
          data-permalink-target={permalinkID != null && item.key === permalinkID ? "" : undefined}
        >
          {#if row === undefined}
            {#if placeholder}
              {@render placeholder(item.index, item.key)}
            {:else}
              <div
                data-zero-virtual-placeholder=""
                aria-hidden="true"
                style:height="{estimateSize(item.index)}px"
              >
                <div data-zero-virtual-placeholder-fill=""></div>
              </div>
            {/if}
          {:else}
            {@render children(
              row,
              item.index,
              item.index === 0 ? undefined : (store.rowAt(item.index - 1) ?? null),
              store.atEnd && item.index === (store.items.at(-1)?.index ?? -1)
                ? undefined
                : (store.rowAt(item.index + 1) ?? null)
            )}
          {/if}
        </div>
      {/each}
      <div
        bind:this={spacerAfter}
        data-zero-virtual-spacer="after"
        aria-hidden="true"
        style:height="{store.spaceAfter}px"
        style:--zero-virtual-row-height="{estimateSize(store.items.at(-1)?.index ?? 0)}px"
      >
        <div data-zero-virtual-spacer-fill=""></div>
      </div>
    </div>
    {#if store.error !== undefined}
      {@render error?.(store.error)}
    {:else if isLoadingMoreItems}
      <DelayedShow delayMs={loaderDelayMs}>{@render loadingMoreItems?.()}</DelayedShow>
    {/if}
  {:else if !store.complete}
    <DelayedShow delayMs={loaderDelayMs}>{@render skeleton?.()}</DelayedShow>
  {:else if !permalinkMissing}
    {@render empty?.()}
  {/if}
</div>
