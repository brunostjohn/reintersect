<script lang="ts" generics="TRow, TStartRow">
  import type { Attachment } from "svelte/attachments";
  import type { OverlayGeometry, RowRefreshOptions, ScrollToIndexOptions } from "./props";
  import type { ZeroVirtualListInnerProps } from "./tailedProps";
  import type { RowKey } from "./types";
  import {
    measureRow,
    RunesVirtualizer,
    recordedScrollTo,
    withPrependAnchor,
  } from "@reintersect/virtual-svelte";
  import { flushSync, untrack } from "svelte";
  import { canonicalJson } from "./canonicalJson";
  import { ComposerAnchor, provideComposerAnchor } from "./composerAnchor.svelte";
  import { CompositeRows } from "./composite.svelte";
  import DelayedShow from "./DelayedShow.svelte";
  import { EdgeGeometry } from "./edgeGeometry.svelte";
  import { EffectiveViewport } from "./effectiveViewport.svelte";
  import { EndFollow } from "./endFollow.svelte";
  import { type AnchorCapture, HistoryAnchor } from "./history.svelte";
  import { Lander } from "./lander";
  import { ensureVisibleOffset, navigationOffset } from "./navigationOffset";
  import { OVERLAY_PIN_VIEW_MARGIN_PX, provideOverlayPin } from "./overlayPin.svelte";
  import { DEFAULT_PAGE_SIZE, Pagers } from "./pagers.svelte";
  import { ParkPager } from "./parkPager.svelte";
  import { provideRowRemeasure } from "./rowRemeasure";
  import { provideRowSync, RowSync } from "./rowSync.svelte";
  import { provideRowUpgrades } from "./rowUpgrades.svelte";
  import { provideRowVisibility, ROW_INTERACTIVE_OVERSCAN } from "./rowVisibility.svelte";
  import { RowRun } from "./run.svelte";
  import { ScrollCalm } from "./scrollCalm.svelte";
  import { provideScrollHover } from "./scrollHover.svelte";
  import { TargetFlow } from "./target.svelte";
  import { Travel } from "./travel.svelte";
  import { createOptionsThunk } from "./virtualizerOptions.svelte";

  const LIST_SKELETON_DELAY_MS = 300;
  const VEIL_SKELETON_DELAY_MS = 120;
  const EDGE_INDICATOR_DELAY_MS = 150;

  let {
    getScrollElement,
    getPageQuery,
    getSingleQuery,
    toStartRow,
    getRowKey,
    compareRows,
    shouldHoldLiveRow,
    mergeHeldLiveRow,
    listContextParams,
    listDir,
    pageSize,
    itemSize,
    overscan,
    viewportInsetTop = 0,
    viewportInsetBottom = 0,
    permalinkID,
    historyKey,
    initialAnchor,
    followMotion,
    stationaryReader,
    tailRows,
    endInset,
    controller = $bindable(),
    class: className,
    children,
    listSkeleton,
    edgeIndicator,
    empty,
    permalinkNotFound,
    error,
    overlay,
    ..._reserved
  }: ZeroVirtualListInnerProps<TRow, TStartRow> = $props();

  let listElement = $state<HTMLElement | null>(null);
  let navigationTarget = $state<RowKey | null>(null);
  let navigationHighlight = $state<{ key: RowKey } | null>(null);
  let hasNavigated = $state(false);
  $effect(() => {
    const request = navigationHighlight;
    if (request === null) return;

    const frame = requestAnimationFrame(() => {
      navigationTarget = request.key;
    });
    const timeout = setTimeout(() => {
      navigationTarget = null;
    }, 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
    };
  });

  const contextHash = $derived(JSON.stringify(canonicalJson(listContextParams ?? null)));
  const NO_TAIL: readonly TRow[] = [];

  // svelte-ignore state_referenced_locally
  const run = new RowRun<TRow>({ keyOf: getRowKey });
  // svelte-ignore state_referenced_locally
  const composite = new CompositeRows<TRow>({
    run,
    keyOf: getRowKey,
    tailRows: () => tailRows ?? NO_TAIL,
  });
  // svelte-ignore state_referenced_locally
  const viewport = new EffectiveViewport({
    getScrollElement,
    getListElement: () => listElement,
  });
  $effect(() => viewport.registerOcclusion({ edge: "bottom", height: endInset ?? 0 }));
  // svelte-ignore state_referenced_locally
  new EndFollow({
    getScrollElement,
    getListElement: () => listElement,
    ledger: () => virtualizer.ledger,
    enabled: () => initialAnchor === "end" && !target.veiled,
    engageAway: () => target.targetKey !== null,
    motion: () => followMotion ?? "instant",
  });
  const composerAnchor = provideComposerAnchor(new ComposerAnchor());
  const anchorIndex = $derived(
    composerAnchor.heldKey === null ? null : (composite.indexOfKey(composerAnchor.heldKey) ?? null),
  );
  // svelte-ignore state_referenced_locally
  const geometry: EdgeGeometry<TRow> = new EdgeGeometry({
    run,
    viewport,
    itemSize,
    pageSize: () => pageSize ?? DEFAULT_PAGE_SIZE,
    scrollOffset: () => virtualizer.scrollOffset,
    totalSize: () => virtualizer.totalSize,
    ranged: () => virtualizer.range !== null,
  });
  // svelte-ignore state_referenced_locally
  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLElement>(
    createOptionsThunk<TRow>({
      rows: composite,
      viewport,
      getScrollElement,
      itemSize,
      overscan: () => overscan,
      initialAnchor,
      pinnedIndex: () => anchorIndex,
      edgeInsets: () => ({
        top: geometry.topInset,
        bottom: geometry.bottomInset + (endInset ?? 0),
      }),
      stationaryReader: () => stationaryReader ?? false,
    }),
  );
  // svelte-ignore state_referenced_locally
  const lander = new Lander({ getScrollElement, ledger: virtualizer.ledger });
  provideOverlayPin({
    // svelte-ignore state_referenced_locally
    getScrollElement,
    ledger: virtualizer.ledger,
    scrollMargin: () => viewport.scrollMargin,
  });
  provideRowRemeasure((element) => {
    const row = element.closest("[data-vrow-key]");
    if (!(row instanceof HTMLElement)) return;

    const key = row.getAttribute("data-vrow-key");
    if (key === null) return;
    if (String(virtualizer.keyOf(Number(row.dataset.vrowIndex)) ?? "") !== key) return;

    virtualizer.forgetSize(key);
    virtualizer.measureElement(row);
  });

  const sizeOfIndex = (index: number) => {
    const measured = virtualizer.items.find((item) => item.index === index);
    if (measured !== undefined) return measured.size;

    const start = virtualizer.startOfIndex(index);
    const next = virtualizer.startOfIndex(index + 1);
    if (start === null || next === null) return itemSize;

    return next - start;
  };

  const centerTargetOf = (index: number) => {
    const start = virtualizer.startOfIndex(index);
    const scroller = getScrollElement();
    if (start === null || scroller === null) return null;
    return navigationOffset({
      rowStart: start,
      rowHeight: sizeOfIndex(index),
      viewportHeight: scroller.clientHeight,
      scrollHeight: scroller.scrollHeight,
      insetTop: Math.max(viewport.scrollPaddingStart, viewportInsetTop),
      insetBottom: Math.max(viewport.scrollPaddingEnd, viewportInsetBottom),
    });
  };

  const offsetTargetOf = (index: number, offset: number) => {
    const start = virtualizer.startOfIndex(index);
    return start === null ? null : Math.max(0, start + offset);
  };

  const captureAnchor = (): AnchorCapture<TStartRow> | null => {
    const scroller = getScrollElement();
    if (scroller === null) return null;

    const offset = scroller.scrollTop;
    const item = virtualizer.items.find((candidate) => candidate.end > offset);
    const row = item === undefined ? undefined : run.rows[item.index];
    if (item === undefined || row === undefined) return null;

    return {
      anchorKey: getRowKey(row),
      anchorStartRow: toStartRow(row),
      offsetWithinAnchor: offset - item.start,
    };
  };

  // svelte-ignore state_referenced_locally
  const history = new HistoryAnchor<TStartRow>({
    historyKey: () => historyKey,
    contextHash: () => contextHash,
    getScrollElement,
    captureAnchor,
    suppressed: () => permalinkID != null,
  });
  // svelte-ignore state_referenced_locally
  const target = new TargetFlow<TRow, TStartRow>({
    run,
    keyOf: getRowKey,
    getSingleQuery: () => getSingleQuery,
    permalinkID: () => permalinkID ?? null,
    initialSeed: history.readSeed(),
    lander,
    centerTargetOf,
    offsetTargetOf,
    toStartRow,
    getPageQuery: () => getPageQuery,
    listDir: () => listDir ?? "backward",
    pageSize: () => pageSize ?? DEFAULT_PAGE_SIZE,
    getScrollElement,
    cancelLanding: () => lander.cancel(),
    landEnd: () => {
      target.abandon();
      flushSync();
      lander.land({
        target: () => {
          const scroller = getScrollElement();
          return scroller === null
            ? null
            : Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        },
      });
    },
    land: (key, ensureVisible = false) => {
      target.abandon();
      if (ensureVisible) lander.cancel();
      navigationTarget = null;
      navigationHighlight = ensureVisible ? null : { key };
      hasNavigated = true;
      flushSync();
      const targetOf = () => {
        const index = composite.indexOfKey(key);
        if (index === undefined) return null;

        if (!ensureVisible) return centerTargetOf(index);

        const scroller = getScrollElement();
        const start = virtualizer.startOfIndex(index);
        if (scroller === null || start === null) return null;

        return ensureVisibleOffset({
          rowStart: start,
          rowHeight: sizeOfIndex(index),
          viewportHeight: scroller.clientHeight,
          scrollHeight: scroller.scrollHeight,
          insetTop: Math.max(viewport.scrollPaddingStart, viewportInsetTop),
          insetBottom: Math.max(viewport.scrollPaddingEnd, viewportInsetBottom),
          scrollOffset: scroller.scrollTop,
        });
      };
      const scroller = getScrollElement();
      const offset = targetOf();
      if (ensureVisible && offset === scroller?.scrollTop) return;

      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (smooth && scroller !== null && offset !== null) {
        const distance = offset - scroller.scrollTop;
        if (Math.abs(distance) > scroller.clientHeight * 2) {
          recordedScrollTo({
            ledger: virtualizer.ledger,
            element: scroller,
            target: offset - Math.sign(distance) * Math.min(96, scroller.clientHeight * 0.15),
          });
        }
      }
      lander.land({ target: targetOf, smooth });
    },
  });
  $effect(() => {
    void permalinkID;
    untrack(() => {
      navigationTarget = null;
      navigationHighlight = null;
      hasNavigated = false;
    });
  });

  const viewportInsets = () => ({
    top: Math.max(viewport.scrollPaddingStart, viewportInsetTop),
    bottom: Math.max(viewport.scrollPaddingEnd, viewportInsetBottom),
  });
  const viewportRows = () => {
    if (target.veiled) return null;

    const { range } = virtualizer;
    const scroller = virtualizer.scrollElement;
    if (range === null || scroller === null) return null;

    const top = virtualizer.scrollOffset + viewportInsets().top;
    const bottom = virtualizer.scrollOffset + scroller.clientHeight - viewportInsets().bottom;
    if (top >= bottom) return null;

    const visibleItems = virtualizer.items.filter(
      (item) =>
        item.index >= range.startIndex &&
        item.index <= range.endIndex &&
        item.end > top &&
        item.start < bottom,
    );
    const [firstItem] = visibleItems;
    const lastItem = visibleItems.at(-1);
    if (firstItem === undefined || lastItem === undefined) return null;

    const first = composite.at(firstItem.index);
    const last = composite.at(lastItem.index);
    if (first === undefined || last === undefined) return null;

    const middle = (top + bottom) / 2;
    const centered = visibleItems.reduce(
      (best, item) =>
        Math.abs((item.start + item.end) / 2 - middle) <
        Math.abs((best.start + best.end) / 2 - middle)
          ? item
          : best,
      firstItem,
    );
    const center = composite.at(centered.index) ?? first;
    return { first, last, center };
  };

  const composerPinHasAuthority = () => {
    const { heldKey } = composerAnchor;
    const scroller = virtualizer.scrollElement;
    if (heldKey === null || scroller === null) return false;

    const item = virtualizer.items.find((candidate) => candidate.key === heldKey);
    if (item === undefined) return false;

    return (
      item.end > scroller.scrollTop - OVERLAY_PIN_VIEW_MARGIN_PX &&
      item.start < scroller.scrollTop + scroller.clientHeight + OVERLAY_PIN_VIEW_MARGIN_PX
    );
  };

  const anchoredMutate = (mutate: () => void) => {
    if (virtualizer.scrollElement === null) {
      mutate();
      return;
    }

    if (composerPinHasAuthority()) {
      mutate();
      flushSync();
      return;
    }

    withPrependAnchor({
      virtualizer,
      ledger: virtualizer.ledger,
      mutate: () => {
        mutate();
        flushSync();
      },
    });
  };
  // svelte-ignore state_referenced_locally
  const travel = new Travel({ getScrollElement, suspended: () => target.pending });

  const tailMutate = (mutate: () => void) => {
    const scroller = getScrollElement();
    if (scroller === null) {
      mutate();
      return;
    }

    const before = scroller.scrollTop;
    mutate();
    flushSync();
    const maxOffset = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (before > maxOffset) virtualizer.ledger.record(maxOffset);
  };

  const clampedMutate = (mutate: () => void) => {
    anchoredMutate(mutate);

    const scroller = getScrollElement();
    if (scroller === null) return;

    const maxOffset = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    if (scroller.scrollTop > maxOffset) virtualizer.ledger.record(maxOffset);
  };
  // svelte-ignore state_referenced_locally
  const rowSync = provideRowSync(
    new RowSync<TRow>({
      run,
      keyOf: getRowKey,
      getSingleQuery: () => getSingleQuery,
      compareRows: () => compareRows,
      targetPending: () => target.pending,
      clampedMutate,
    }),
  );
  // svelte-ignore state_referenced_locally
  const pagers = new Pagers<TRow, TStartRow>({
    run,
    keyOf: getRowKey,
    toStartRow,
    getPageQuery: () => getPageQuery,
    listDir: () => listDir ?? "backward",
    initialAnchor: () => initialAnchor,
    pageSize: () => pageSize ?? DEFAULT_PAGE_SIZE,
    getScrollElement,
    distanceToEdgePx: (edge) => geometry.distanceTo(edge),
    viewportHeight: () => viewport.height,
    pageContentPx: () => geometry.pageContentPx,
    pageEstimatePx: () => geometry.pageEstimatePx,
    isScrolling: () => virtualizer.isScrolling,
    anchoredMutate,
    tailMutate,
    targetPending: () => target.pending,
    restoreID: () => target.restoreID,
    travelDirection: () => travel.direction,
    bracketOriginKey: () => target.bracketOriginKey,
    shouldHoldLiveRow,
    mergeHeldLiveRow,
  });

  const scrollToEnd = () => {
    target.recordInteraction();
    const scroller = getScrollElement();
    if (scroller === null) return;

    recordedScrollTo({
      ledger: virtualizer.ledger,
      element: scroller,
      target: Math.max(0, scroller.scrollHeight - scroller.clientHeight),
    });
  };

  controller = {
    applyPendingStructuralChanges: () => pagers.applyPendingStructuralChanges(),
    scrollToIndex: (index: number, options?: ScrollToIndexOptions) => {
      target.recordInteraction();
      virtualizer.scrollToIndex(
        index,
        options?.align === undefined ? {} : { align: options.align },
      );
    },
    scrollToEnd,
    scrollToStart: () => {
      target.recordInteraction();
      lander.land({
        target: () => 0,
        smooth: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      });
    },
    navigateToKey: (key: RowKey, start?: TStartRow) => target.navigate(key, start),
    ensureVisible: (key: RowKey, start?: TStartRow) => target.ensureVisible(key, start),
    navigateToEnd: () => target.navigateToEnd(),
    get navigationPending() {
      return target.navigationPending;
    },
    get navigationFailed() {
      return target.failed;
    },
    get navigationInteraction() {
      return target.interaction;
    },
    get navigationKey() {
      return target.navigationKey;
    },
    get viewportInsets() {
      return viewportInsets();
    },
    get viewportPosition() {
      const scroller = virtualizer.scrollElement;
      const first = virtualizer.startOfIndex(0);
      const last = virtualizer.startOfIndex(composite.length - 1);
      if (scroller === null || first === null || last === null || target.veiled) return null;
      const top = virtualizer.scrollOffset + viewportInsets().top;
      const bottom = virtualizer.scrollOffset + scroller.clientHeight - viewportInsets().bottom;
      if (bottom <= first) return "before";
      if (top >= last + sizeOfIndex(composite.length - 1)) return "after";
      return "inside";
    },
    remove: (keys: readonly RowKey[]) => rowSync.remove(keys),
    refresh: (key: RowKey, options?: RowRefreshOptions) => rowSync.refresh(key, options),
    get loadedRows() {
      return run.rows;
    },
    get complete() {
      return pagers.complete;
    },
    get hasPendingStructuralChanges() {
      return pagers.hasPendingStructuralChanges;
    },
    get pendingStructuralKeys() {
      return pagers.pendingStructuralKeys;
    },
    get total() {
      return composite.length;
    },
    get provenStart() {
      return run.provenStart;
    },
    get provenEnd() {
      return run.provenEnd;
    },
    get viewportRows() {
      return viewportRows();
    },
  };

  $effect(() => {
    const observed = { offset: getScrollElement()?.scrollTop ?? 0 };
    return virtualizer.ledger.subscribe((kind, offset) => {
      const moved = offset !== observed.offset;
      observed.offset = offset;
      if (kind === "user" && moved) target.recordInteraction();
    });
  });

  const scrollHover = provideScrollHover(() => getScrollElement());
  const scrollCalm = new ScrollCalm({
    getElement: () => getScrollElement(),
    ledger: () => virtualizer.ledger,
    onScrollCancel: scrollHover.cancel,
    onScrollEnd: scrollHover.reconcile,
    onScrollStart: scrollHover.invalidate,
  });
  // svelte-ignore state_referenced_locally
  new ParkPager<TRow, TStartRow>({
    run,
    keyOf: getRowKey,
    toStartRow,
    getPageQuery: () => getPageQuery,
    listDir: () => listDir ?? "backward",
    entryEdge: pagers.entryEdge,
    pageSize: () => pageSize ?? DEFAULT_PAGE_SIZE,
    calm: () => scrollCalm.calm,
    targetPending: () => target.pending || pagers.hasPendingStructuralChanges,
    visibleRange: () => virtualizer.range,
    getScrollElement,
    parkMutate: clampedMutate,
  });
  provideRowUpgrades(() => target.veiled || scrollCalm.calm);
  provideRowVisibility(ROW_INTERACTIVE_OVERSCAN, () => getScrollElement(), viewportInsets);

  $effect(() => {
    void run.rows;
    void composite.tailSignature;
    scrollHover.refresh();
  });

  $effect(() => {
    const anchored = anchorIndex;
    if (anchored === null) return;

    return virtualizer.overrideSizeAdjustment((item) => item.index < anchored);
  });

  $effect(() => {
    if (!target.veiled || run.length === 0) return;

    const scroller = getScrollElement();
    if (scroller === null) return;

    const abandon = () => target.abandon();
    const gestures = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const gesture of gestures) scroller.addEventListener(gesture, abandon, { passive: true });
    return () => {
      for (const gesture of gestures) scroller.removeEventListener(gesture, abandon);
    };
  });

  $effect(() => {
    const scroller = getScrollElement();
    if (scroller === null) return;

    const previous = scroller.style.overflowAnchor;
    scroller.style.overflowAnchor = "none";
    return () => {
      scroller.style.overflowAnchor = previous;
    };
  });

  const attachments = new Map<RowKey, Attachment<HTMLElement>>();
  const attachmentFor = (key: RowKey): Attachment<HTMLElement> => {
    const cached = attachments.get(key);
    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => composite.indexOfKey(key) ?? -1);
    attachments.set(key, attachment);
    return attachment;
  };
  $effect(() => {
    void composite.tailSignature;
    const present = new Set(run.rows.map(getRowKey));
    untrack(() => {
      for (const row of composite.tail) present.add(getRowKey(row));
      for (const key of [...attachments.keys()]) {
        if (!present.has(key)) attachments.delete(key);
      }
    });
  });

  const neighbourAt = (index: number) => {
    if (index < 0) return run.provenStart ? undefined : null;
    if (index >= composite.length) {
      return composite.tail.length > 0 || run.provenEnd ? undefined : null;
    }

    return composite.at(index);
  };

  const isPermalinkTarget = (key: RowKey) => {
    const { targetKey } = target;
    return !hasNavigated && targetKey !== null && String(key) === String(targetKey);
  };

  const overlayItemOf = (key: RowKey) =>
    virtualizer.items.find((candidate) => candidate.key === key);
  const overlayGeometry: OverlayGeometry = {
    topOf: (key) => {
      const item = overlayItemOf(key);
      return item === undefined ? null : item.start - viewport.scrollMargin;
    },
    sizeOf: (key) => overlayItemOf(key)?.size ?? null,
  };
</script>

{#snippet edgeRegion(edge: "start" | "end", inset: number, regionTop: number)}
  <div
    aria-hidden="true"
    data-virtual-edge={edge}
    style:position="absolute"
    style:top="{regionTop}px"
    style:left="0"
    style:right="0"
    style:height="{inset}px"
    style:overflow="hidden"
  >
    {#if pagers.edgeLoading(edge)}
      <DelayedShow delayMs={EDGE_INDICATOR_DELAY_MS}>
        <div
          style:position="absolute"
          style:inset="0"
          style:display="flex"
          style:align-items="center"
          style:justify-content="center"
        >
          {@render edgeIndicator?.(edge)}
        </div>
      </DelayedShow>
    {/if}
  </div>
{/snippet}

{#if target.missing}
  {@render permalinkNotFound?.()}
{/if}

{#if pagers.error !== undefined && composite.length === 0 && error !== undefined}
  {@render error(pagers.error)}
{:else if composite.length > 0}
  <div
    bind:this={listElement}
    data-virtual-sizer=""
    class={className}
    style:position="relative"
    style:width="100%"
    style:flex-shrink="0"
    style:height="{virtualizer.totalSize}px"
    style:visibility={target.veiled ? "hidden" : null}
  >
    {#if target.veiled}
      <div
        data-virtual-veil=""
        style:position="sticky"
        style:top="0"
        style:height="{Math.min(viewport.height, virtualizer.totalSize)}px"
        style:overflow="hidden"
        style:visibility="visible"
        style:z-index="1"
      >
        <DelayedShow delayMs={VEIL_SKELETON_DELAY_MS}>{@render listSkeleton?.()}</DelayedShow>
      </div>
    {/if}
    {#if geometry.topInset > 0}
      {@render edgeRegion("start", geometry.topInset, 0)}
    {/if}
    {#if geometry.bottomInset > 0}
      {@render edgeRegion(
        "end",
        geometry.bottomInset,
        virtualizer.totalSize - geometry.bottomInset,
      )}
    {/if}
    {#each virtualizer.items as item (item.key)}
      {@const row = composite.at(item.index)}
      {#if row !== undefined}
        <div
          data-vrow-index={item.index}
          data-vrow-key={String(item.key)}
          data-navigation-target={navigationTarget === getRowKey(row) ? "" : undefined}
          data-permalink-target={isPermalinkTarget(getRowKey(row)) ? "" : undefined}
          style:position="absolute"
          style:top="{item.start - viewport.scrollMargin - virtualizer.pendingShift}px"
          style:left="0"
          style:right="0"
          {@attach attachmentFor(getRowKey(row))}
        >
          {@render children(row, item.index, neighbourAt(item.index - 1), neighbourAt(item.index + 1))}
        </div>
      {/if}
    {/each}

    {#if overlay}
      <div
        data-virtual-overlay=""
        style:position="absolute"
        style:top="0px"
        style:left="0px"
        style:right="0px"
        style:bottom="0px"
        style:z-index="2"
        style:pointer-events="none"
      >
        {@render overlay(overlayGeometry)}
      </div>
    {/if}
  </div>
  {#if pagers.error !== undefined}
    {@render error?.(pagers.error)}
  {/if}
{:else if !pagers.complete || target.pending}
  <DelayedShow delayMs={LIST_SKELETON_DELAY_MS}>{@render listSkeleton?.()}</DelayedShow>
{:else}
  {@render empty?.()}
{/if}
