<script lang="ts" generics="TRow, TStartRow">
  import type { Attachment } from "svelte/attachments";
  import type { RowRefreshOptions, ScrollToIndexOptions } from "./props";
  import type { ZeroVirtualListInnerProps } from "./tailedProps";
  import type { RowKey } from "./types";
  import { measureRow, RunesVirtualizer, recordedScrollTo } from "@reintersect/virtual-svelte";
  import { flushSync, untrack } from "svelte";
  import { canonicalJson } from "./canonicalJson";
  import { CompositeRows } from "./composite.svelte";
  import DelayedShow from "./DelayedShow.svelte";
  import { EdgeGeometry } from "./edgeGeometry.svelte";
  import { EffectiveViewport } from "./effectiveViewport.svelte";
  import { EndFollow, RETURN_QUIET_MS } from "./endFollow.svelte";
  import { type AnchorCapture, HistoryAnchor } from "./history.svelte";
  import { Lander } from "./lander";
  import { useListSettling } from "./listSettling";
  import { ensureVisibleOffset, navigationOffset } from "./navigationOffset";
  import { DEFAULT_PAGE_SIZE, Pagers } from "./pagers.svelte";
  import { ParkPager } from "./parkPager.svelte";
  import { ReaderScroll } from "./readerScroll.svelte";
  import { RowFollow } from "./rowFollow.svelte";
  import { RowSpans } from "./rowSpans";
  import { provideRowSync, RowSync } from "./rowSync.svelte";
  import { provideRowUpgrades } from "./rowUpgrades.svelte";
  import { provideRowVisibility, ROW_INTERACTIVE_OVERSCAN } from "./rowVisibility.svelte";
  import { RowRun } from "./run.svelte";
  import { ScrollCalm } from "./scrollCalm.svelte";
  import { provideScrollHover } from "./scrollHover.svelte";
  import { TargetFlow } from "./target.svelte";
  import { Travel } from "./travel.svelte";
  import { createOptionsThunk, createRowEstimate } from "./virtualizerOptions.svelte";

  const LIST_SKELETON_DELAY_MS = 300;
  const VEIL_SKELETON_DELAY_MS = 120;
  const EDGE_INDICATOR_DELAY_MS = 150;
  const NAVIGATION_HIGHLIGHT_MS = 2500;

  let {
    getScrollElement,
    getPageQuery,
    getSingleQuery,
    toStartRow,
    getRowKey,
    groupEndKey,
    hiddenRowKeys,
    compareRows,
    shouldHoldLiveRow,
    mergeHeldLiveRow,
    listContextParams,
    listDir,
    pageSize,
    lookaheadViewports,
    itemSize,
    estimateRowSize,
    overscan,
    pinnedRowKeys,
    viewportInsetTop = 0,
    viewportInsetBottom = 0,
    permalinkID,
    historyKey,
    initialAnchor,
    followMotion,
    stationaryReader,
    tailRows,
    isTailRowRetired,
    endInset,
    controller = $bindable(),
    class: className,
    children,
    listSkeleton,
    edgeIndicator,
    empty,
    permalinkNotFound,
    error,
    ..._reserved
  }: ZeroVirtualListInnerProps<TRow, TStartRow> = $props();

  let listElement = $state<HTMLElement | null>(null);
  let navigationTarget = $state<RowKey | null>(null);
  let navigationHighlight = $state.raw<{ key: RowKey } | null>(null);
  let navigationArrival = $state.raw<{ key: RowKey } | null>(null);
  let hasNavigated = $state(false);
  $effect(() => {
    const request = navigationHighlight;
    if (request === null) return;

    const frame = requestAnimationFrame(() => {
      navigationTarget = request.key;
    });
    return () => cancelAnimationFrame(frame);
  });
  $effect(() => {
    const request = navigationHighlight;
    if (request === null || navigationArrival !== request) return;

    const timeout = setTimeout(() => {
      navigationTarget = null;
    }, NAVIGATION_HIGHLIGHT_MS);
    return () => clearTimeout(timeout);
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
    compareRows,
    isRetired: isTailRowRetired,
    hiddenKeys: () => hiddenRowKeys,
  });
  // svelte-ignore state_referenced_locally
  const viewport = new EffectiveViewport({
    getScrollElement,
    getListElement: () => listElement,
  });
  $effect(() => viewport.registerOcclusion({ edge: "bottom", height: endInset ?? 0 }));
  // svelte-ignore state_referenced_locally
  const endFollow = new EndFollow({
    getScrollElement,
    getListElement: () => listElement,
    ledger: () => virtualizer.ledger,
    enabled: () => initialAnchor === "end" && !target.veiled && !rowFollow.active,
    contentSize: () => virtualizer.totalSize,
    engageAway: () => target.targetKey !== null,
    motion: () => followMotion ?? "instant",
  });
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
      estimateRowSize,
      overscan: () => overscan,
      initialAnchor,
      edgeInsets: () => ({
        top: geometry.topInset,
        bottom: geometry.bottomInset + (endInset ?? 0),
      }),
      stationaryReader: () => stationaryReader ?? false,
      pinnedRowKeys: () => pinnedRowKeys,
    }),
  );
  // svelte-ignore state_referenced_locally
  const lander = new Lander({ getScrollElement, ledger: virtualizer.ledger });

  // svelte-ignore state_referenced_locally
  const readerScroll = new ReaderScroll({ getScrollElement, ledger: virtualizer.ledger });

  // svelte-ignore state_referenced_locally
  const spans = new RowSpans<TRow>({
    virtualizer,
    rows: composite,
    estimateSize: createRowEstimate({ rows: composite, itemSize, estimateRowSize }),
    groupEndKey,
  });

  const centerTargetOf = (key: RowKey) => {
    const span = spans.spanOf(key);
    const scroller = getScrollElement();
    if (span === undefined || scroller === null) return null;
    return navigationOffset({
      rowStart: span.start,
      rowHeight: span.size,
      viewportHeight: scroller.clientHeight,
      scrollHeight: scroller.scrollHeight,
      insetTop: Math.max(viewport.scrollPaddingStart, viewportInsetTop),
      insetBottom: Math.max(viewport.scrollPaddingEnd, viewportInsetBottom),
    });
  };

  const offsetTargetOf = (key: RowKey, offset: number) => {
    const index = composite.indexOfKey(key);
    const start = index === undefined ? null : virtualizer.startOfIndex(index);
    return start === null ? null : Math.max(0, start + offset);
  };

  const captureAnchor = (): AnchorCapture<TStartRow> | null => {
    const scroller = getScrollElement();
    if (scroller === null) return null;

    const offset = scroller.scrollTop;
    const item = virtualizer.items.find((candidate) => candidate.end > offset);
    const row =
      item === undefined || composite.isTailIndex(item.index)
        ? undefined
        : composite.at(item.index);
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
      lander.land({
        target: () => {
          const scroller = getScrollElement();
          return scroller === null
            ? null
            : Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        },
      });
    },
    land: (key, { ensureVisible = false, smoothFollow = false }) => {
      target.abandon();
      if (ensureVisible) lander.cancel();
      navigationTarget = null;
      const highlight = ensureVisible ? null : { key };
      navigationHighlight = highlight;
      navigationArrival = null;
      hasNavigated = true;
      if (rowFollow.land({ key, smooth: smoothFollow })) {
        navigationArrival = highlight;
        return;
      }

      const targetOf = () => {
        if (!ensureVisible) return centerTargetOf(key);

        const scroller = getScrollElement();
        const span = spans.spanOf(key);
        if (scroller === null || span === undefined) return null;

        return ensureVisibleOffset({
          rowStart: span.start,
          rowHeight: span.size,
          viewportHeight: scroller.clientHeight,
          scrollHeight: scroller.scrollHeight,
          insetTop: Math.max(viewport.scrollPaddingStart, viewportInsetTop),
          insetBottom: Math.max(viewport.scrollPaddingEnd, viewportInsetBottom),
          scrollOffset: scroller.scrollTop,
        });
      };
      const scroller = getScrollElement();
      const offset = targetOf();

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
      const arrive = () => {
        if (highlight === null || navigationHighlight !== highlight) return;

        navigationArrival = highlight;
      };
      lander.land({ target: targetOf, smooth, onStable: arrive, onDone: arrive });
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

  // svelte-ignore state_referenced_locally
  const rowFollow = new RowFollow({
    getScrollElement,
    getListElement: () => listElement,
    virtualizer,
    lander,
    rows: composite,
    viewport,
    insetBottom: () => viewportInsetBottom,
    sizeOfIndex: spans.sizeOfIndex,
    target,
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
    rowFollow.mutate(mutate);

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
      settled: () => {
        pagers.reclaimRows();
        parkPager.reclaimRows();
      },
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
    hiddenBeyond: (edge) => composite.hiddenBeyond(edge),
    viewportHeight: () => viewport.height,
    lookaheadViewports: () => lookaheadViewports,
    pageContentPx: () => geometry.pageContentPx,
    pageEstimatePx: () => geometry.pageEstimatePx,
    isScrolling: () => virtualizer.isScrolling,
    anchoredMutate: rowFollow.mutate,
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

    if (scroller.style.overflowY !== "hidden") {
      const { overflowY } = scroller.style;
      scroller.style.overflowY = "hidden";
      setTimeout(() => {
        scroller.style.overflowY = overflowY;
      }, RETURN_QUIET_MS);
    }
    endFollow.holdEnd();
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
    followKey: (key: RowKey, start?: TStartRow) => target.follow(key, start),
    stopFollowing: () => target.stopFollowing(),
    get followingKey() {
      return target.followingKey;
    },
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
    get viewport() {
      const scroller = virtualizer.scrollElement;
      if (scroller === null || target.veiled) return null;

      const offset = virtualizer.scrollOffset;
      return {
        top: offset + viewportInsets().top,
        bottom: offset + viewport.height - viewportInsets().bottom,
        offset,
        maxOffset: Math.max(0, scroller.scrollHeight - viewport.height),
      };
    },
    get readerScroll() {
      return readerScroll.position;
    },
    get viewportPosition() {
      const scroller = virtualizer.scrollElement;
      const first = virtualizer.startOfIndex(0);
      const last = virtualizer.startOfIndex(composite.length - 1);
      if (scroller === null || first === null || last === null || target.veiled) return null;
      const top = virtualizer.scrollOffset + viewportInsets().top;
      const bottom = virtualizer.scrollOffset + scroller.clientHeight - viewportInsets().bottom;
      if (bottom <= first) return "before";
      if (top >= last + spans.sizeOfIndex(composite.length - 1)) return "after";
      return "inside";
    },
    remove: (keys: readonly RowKey[]) => rowSync.remove(keys),
    refresh: (key: RowKey, options?: RowRefreshOptions) => rowSync.refresh(key, options),
    spanOf: (key: RowKey) => spans.spanOf(key),
    get loadedRows() {
      return run.rows;
    },
    get complete() {
      return pagers.complete;
    },
    get error() {
      return pagers.error;
    },
    get openingPending() {
      return target.veiled;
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

  const scrollHover = provideScrollHover(() => getScrollElement());
  const scrollCalm = new ScrollCalm({
    getElement: () => getScrollElement(),
    ledger: () => virtualizer.ledger,
    onScrollCancel: scrollHover.cancel,
    onScrollEnd: scrollHover.reconcile,
    onScrollStart: scrollHover.invalidate,
  });
  // svelte-ignore state_referenced_locally
  const parkPager = new ParkPager<TRow, TStartRow>({
    run,
    keyOf: getRowKey,
    toStartRow,
    getPageQuery: () => getPageQuery,
    listDir: () => listDir ?? "backward",
    entryEdge: pagers.entryEdge,
    pageSize: () => pageSize ?? DEFAULT_PAGE_SIZE,
    calm: () => scrollCalm.calm,
    targetPending: () => target.pending || pagers.hasPendingStructuralChanges,
    visibleRange: () => composite.runRange(virtualizer.range),
    getScrollElement,
    parkMutate: clampedMutate,
  });
  const settling = useListSettling();
  provideRowUpgrades(() => settling?.() !== true && (target.veiled || scrollCalm.calm));
  provideRowVisibility(ROW_INTERACTIVE_OVERSCAN, () => getScrollElement(), viewportInsets);

  $effect(() => {
    void run.rows;
    void composite.tailSignature;
    scrollHover.refresh();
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

    const measure = measureRow(virtualizer, () => composite.indexOfKey(key) ?? -1);
    const attachment: Attachment<HTMLElement> = (node) => untrack(() => measure(node));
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
      return composite.isTailIndex(composite.length - 1) || run.provenEnd ? undefined : null;
    }

    return composite.at(index);
  };

  const isPermalinkTarget = (key: RowKey) => {
    const { targetKey } = target;
    return !hasNavigated && targetKey !== null && String(key) === String(targetKey);
  };

  const renderedRows = $derived(
    virtualizer.items.flatMap((item) => {
      const row = composite.at(item.index);
      return row === undefined || getRowKey(row) !== item.key ? [] : [{ item, row }];
    }),
  );
</script>

{#snippet edgeRegion(edge: "start" | "end", inset: number, regionTop: number)}
  <div
    aria-hidden="true"
    data-virtual-edge={edge}
    style:position="absolute"
    style:top="{regionTop - virtualizer.pendingShift}px"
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
    style:height="{virtualizer.totalSize - virtualizer.pendingShift}px"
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
    {#each renderedRows as rendered (rendered.item.key)}
      {@const row = rendered.row}
      {@const index = rendered.item.index}
      {@const previous = neighbourAt(index - 1)}
      {@const next = neighbourAt(index + 1)}

      <div
        data-vrow-index={index}
        data-vrow-key={String(rendered.item.key)}
        data-navigation-target={navigationTarget === getRowKey(row) ? "" : undefined}
        data-permalink-target={isPermalinkTarget(getRowKey(row)) ? "" : undefined}
        style:position="absolute"
        style:top="{rendered.item.start - viewport.scrollMargin - virtualizer.pendingShift}px"
        style:left="0"
        style:right="0"
        {@attach attachmentFor(getRowKey(row))}
      >
        {@render children(row, index, previous, next)}
      </div>
    {/each}
  </div>
  {#if pagers.error !== undefined}
    {@render error?.(pagers.error)}
  {/if}
{:else if !pagers.complete || target.pending}
  <DelayedShow delayMs={LIST_SKELETON_DELAY_MS}>{@render listSkeleton?.()}</DelayedShow>
{:else}
  {@render empty?.()}
{/if}
