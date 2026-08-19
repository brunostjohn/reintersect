<script lang="ts" generics="TRow, TStartRow">
  import type { Attachment } from "svelte/attachments";
  import type {
    OverlayGeometry,
    RowRefreshOptions,
    ScrollToIndexOptions,
    ZeroVirtualListProps,
  } from "./props";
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
  import DelayedShow from "./DelayedShow.svelte";
  import { EdgeGeometry } from "./edgeGeometry.svelte";
  import { EffectiveViewport } from "./effectiveViewport.svelte";
  import { type AnchorCapture, HistoryAnchor } from "./history.svelte";
  import { Lander } from "./lander";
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

  const LIST_SKELETON_DELAY_MS = 200;
  const VEIL_SKELETON_DELAY_MS = 120;
  const EDGE_INDICATOR_DELAY_MS = 150;
  const LANDING_SETTLE_MS = 500;

  let {
    getScrollElement,
    getPageQuery,
    getSingleQuery,
    toStartRow,
    getRowKey,
    compareRows,
    listContextParams,
    listDir,
    pageSize,
    itemSize,
    overscan,
    permalinkID,
    historyKey,
    initialAnchor,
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
  }: ZeroVirtualListProps<TRow, TStartRow> = $props();

  let listElement = $state<HTMLElement | null>(null);

  const contextHash = $derived(JSON.stringify(canonicalJson(listContextParams ?? null)));

  // svelte-ignore state_referenced_locally
  const run = new RowRun<TRow>({ keyOf: getRowKey });
  // svelte-ignore state_referenced_locally
  const viewport = new EffectiveViewport({
    getScrollElement,
    getListElement: () => listElement,
  });
  const composerAnchor = provideComposerAnchor(new ComposerAnchor());
  const anchorIndex = $derived(
    composerAnchor.heldKey === null ? null : (run.indexOfKey(composerAnchor.heldKey) ?? null),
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
      run,
      keyOf: getRowKey,
      viewport,
      getScrollElement,
      itemSize,
      overscan: () => overscan,
      initialAnchor,
      pinnedIndex: () => anchorIndex,
      edgeInsets: () => ({ top: geometry.topInset, bottom: geometry.bottomInset }),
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
    const start = virtualizer.startOfIndex(index);
    const next = virtualizer.startOfIndex(index + 1);
    if (start === null || next === null) return itemSize;

    return next - start;
  };

  const centerTargetOf = (index: number) => {
    const start = virtualizer.startOfIndex(index);
    if (start === null) return null;

    return viewport.centerOffset({
      targetTop: start - viewport.scrollMargin,
      targetHeight: sizeOfIndex(index),
      totalSize: virtualizer.totalSize,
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
  });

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
    travelDirection: () => travel.direction,
    bracketOriginKey: () => target.bracketOriginKey,
  });

  controller = {
    scrollToIndex: (index: number, options?: ScrollToIndexOptions) =>
      virtualizer.scrollToIndex(
        index,
        options?.align === undefined ? {} : { align: options.align },
      ),
    remove: (keys: readonly RowKey[]) => rowSync.remove(keys),
    refresh: (key: RowKey, options?: RowRefreshOptions) => rowSync.refresh(key, options),
    get loadedRows() {
      return run.rows;
    },
    get complete() {
      return pagers.complete;
    },
    get total() {
      return run.length;
    },
    get provenStart() {
      return run.provenStart;
    },
    get provenEnd() {
      return run.provenEnd;
    },
  };

  const scrollHover = provideScrollHover(() => getScrollElement());
  const scrollCalm = new ScrollCalm({
    getElement: () => getScrollElement(),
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
    targetPending: () => target.pending,
    visibleRange: () => virtualizer.range,
    getScrollElement,
    parkMutate: clampedMutate,
  });
  provideRowUpgrades(() => target.veiled || scrollCalm.calm);
  provideRowVisibility(ROW_INTERACTIVE_OVERSCAN, () => getScrollElement());

  $effect(() => {
    void run.rows;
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

  // svelte-ignore state_referenced_locally
  if (initialAnchor === "end") {
    const landing = { done: false, settleTimer: null as ReturnType<typeof setTimeout> | null };
    const finishLanding = () => {
      landing.done = true;
      if (landing.settleTimer !== null) clearTimeout(landing.settleTimer);
      landing.settleTimer = null;
    };
    const repinToEnd = () => {
      if (landing.done || target.pending || permalinkID != null) return;
      if (virtualizer.totalSize === 0) return;

      const scroller = getScrollElement();
      if (scroller === null) return;

      const distance = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
      if (distance > 0.5) {
        if (landing.settleTimer !== null) clearTimeout(landing.settleTimer);
        landing.settleTimer = null;
        recordedScrollTo({
          ledger: virtualizer.ledger,
          element: scroller,
          target: scroller.scrollHeight - scroller.clientHeight,
        });
        return;
      }

      landing.settleTimer ??= setTimeout(finishLanding, LANDING_SETTLE_MS);
    };
    $effect(() => {
      const scroller = getScrollElement();
      if (landing.done || scroller === null) return;

      const gestures = ["wheel", "touchstart", "pointerdown"] as const;
      for (const gesture of gestures) {
        scroller.addEventListener(gesture, finishLanding, { passive: true });
      }
      return () => {
        for (const gesture of gestures) scroller.removeEventListener(gesture, finishLanding);
      };
    });
    $effect(() => {
      if (landing.done) return;

      return virtualizer.ledger.subscribe(() => queueMicrotask(repinToEnd));
    });
    $effect(() => {
      void virtualizer.totalSize;
      repinToEnd();
    });
    $effect(() => () => {
      if (landing.settleTimer !== null) clearTimeout(landing.settleTimer);
    });
  }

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

    const attachment = measureRow(virtualizer, () => run.indexOfKey(key) ?? -1);
    attachments.set(key, attachment);
    return attachment;
  };
  $effect(() => {
    const present = new Set(run.rows.map(getRowKey));
    untrack(() => {
      for (const key of [...attachments.keys()]) {
        if (!present.has(key)) attachments.delete(key);
      }
    });
  });

  const neighbourAt = (index: number) => {
    if (index < 0) return run.provenStart ? undefined : null;
    if (index >= run.length) return run.provenEnd ? undefined : null;

    return run.rows[index];
  };

  const isPermalinkTarget = (key: RowKey) => {
    const { targetKey } = target;
    return targetKey !== null && String(key) === String(targetKey);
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

{#if pagers.error !== undefined && run.length === 0 && error !== undefined}
  {@render error(pagers.error)}
{:else if run.length > 0}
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
      {@const row = run.rows[item.index]}
      {#if row !== undefined}
        <div
          data-vrow-index={item.index}
          data-vrow-key={String(item.key)}
          data-permalink-target={isPermalinkTarget(getRowKey(row)) ? "" : undefined}
          style:position="absolute"
          style:top="{item.start - viewport.scrollMargin}px"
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
