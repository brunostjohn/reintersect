<script lang="ts" generics="TRow">
  import type { VirtualItem } from "@reintersect/virtual-svelte";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type {
    ViewerAnchor,
    ViewerEdgeState,
    ViewerListTarget,
    ViewerNeighbour,
    ViewerPaging,
    ViewerRun,
  } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import {
    measureRow,
    RunesVirtualizer,
    recordedScrollTo,
    withPrependAnchor,
  } from "@reintersect/virtual-svelte";
  import { Array, Option } from "effect";
  import { flushSync, untrack } from "svelte";
  import { captureViewerAnchor } from "./viewerAnchorCapture.svelte";
  import { DelayedFlag } from "./viewerDelayedFlag.svelte";
  import { flowMeasurements, measureBorderBox, scrollMarginOf } from "./viewerHandover";
  import { ViewerLanding } from "./viewerLanding.svelte";
  import { edgeState, flowWindow, isPrepend, neighbourAt } from "./viewerPages";
  import { scrollParentOf, suppressOverflowAnchor } from "./viewerScroller";
  import "./viewerPermalinkRing.css";

  interface ViewerSeed {
    readonly measurements: VirtualItem[];
    readonly offset: number;
  }

  interface Props {
    run: ViewerRun<TRow>;
    paging: ViewerPaging;
    keyOf: (row: TRow) => string;
    idOf: (row: TRow) => string;
    estimateSize: number;
    target: ViewerListTarget | null;
    onAnchor?: (anchor: ViewerAnchor) => void;
    row: Snippet<[TRow, ViewerNeighbour<TRow>, ViewerNeighbour<TRow>]>;
    skeleton: Snippet;
  }

  const { run, paging, keyOf, idOf, estimateSize, target, onAnchor, row, skeleton }: Props =
    $props();

  const EDGE_INSET_PX = 64;
  const PREFETCH_VIEWPORTS = 1.5;
  const OVERSCAN = 4;
  const SPINNER_DELAY_MS = 150;
  const VEIL_SKELETON_DELAY_MS = 120;
  const ROW_CLASS = "flow-root scroll-mt-[var(--connect-viewer-scroll-margin,1.5rem)]";

  // svelte-ignore state_referenced_locally
  let applied = $state.raw(run);
  let listElement = $state<HTMLElement | null>(null);
  let scrollMargin = $state(0);
  let seed = $state.raw<ViewerSeed | null>(null);

  const scrollElement = $derived(
    listElement === null ? null : scrollParentOf(listElement.parentElement),
  );
  const startEdge = $derived(
    edgeState({ fetching: paging.isFetchingPreviousPage, failed: paging.isFetchPreviousPageError }),
  );
  const endEdge = $derived(
    edgeState({ fetching: paging.isFetchingNextPage, failed: paging.isFetchNextPageError }),
  );
  const indexByKey = $derived(
    new Map(applied.rows.map((candidate, index) => [keyOf(candidate), index])),
  );

  const indexOfKey = (key: string) => indexByKey.get(key) ?? -1;

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLElement>(() => {
    const { rows, provenStart, provenEnd } = applied;
    if (seed === null || scrollElement === null || rows.length === 0) return null;

    return {
      count: rows.length,
      getScrollElement: () => scrollElement,
      estimateSize: () => estimateSize,
      getItemKey: (index: number) => {
        const candidate = rows[index];
        return candidate === undefined ? index : keyOf(candidate);
      },
      measureElement: measureBorderBox,
      initialMeasurementsCache: seed.measurements,
      initialOffset: seed.offset,
      scrollMargin,
      paddingStart: provenStart ? 0 : EDGE_INSET_PX,
      paddingEnd: provenEnd ? 0 : EDGE_INSET_PX,
      overscan: OVERSCAN,
    };
  });

  const virtual = $derived(seed !== null && virtualizer.scrollElement !== null);
  const flowRange = $derived(
    flowWindow({
      count: applied.rows.length,
      anchor: target === null ? 0 : indexOfKey(target.key),
    }),
  );

  const flowSlots = () =>
    Array.map(applied.rows.slice(flowRange.from, flowRange.to), (current, offset) => ({
      key: keyOf(current),
      index: flowRange.from + offset,
      row: current,
      top: null,
    }));

  const virtualSlots = () =>
    Array.filterMap(virtualizer.items, (item) =>
      Option.map(Option.fromNullable(applied.rows[item.index]), (current) => ({
        key: String(item.key),
        index: item.index,
        row: current,
        top: item.start - scrollMargin,
      })),
    );

  const slots = $derived(virtual ? virtualSlots() : flowSlots());

  const sizeOfIndex = (index: number) =>
    virtualizer.items.find((item) => item.index === index)?.size ?? estimateSize;

  const edgeTop = (edge: "start" | "end") =>
    edge === "start" ? 0 : virtualizer.totalSize - EDGE_INSET_PX;

  const landing = new ViewerLanding({
    virtualizer,
    scrollElement: () => scrollElement,
    indexOfKey,
    sizeOfIndex,
    initialLandedKey: untrack(() => (target?.placement === "center" ? target.key : null)),
  });
  const spinner = new DelayedFlag(
    () => startEdge === "fetching" || endEdge === "fetching",
    SPINNER_DELAY_MS,
  );
  const veilSkeleton = new DelayedFlag(() => landing.active, VEIL_SKELETON_DELAY_MS);

  captureViewerAnchor({
    virtualizer,
    scrollElement: () => scrollElement,
    listElement: () => listElement,
    rows: () => applied.rows,
    keyOf: (candidate) => keyOf(candidate),
    landingActive: () => landing.active,
    onAnchor: () => onAnchor,
  });

  const apply = (next: ViewerRun<TRow>) => {
    if (next !== run || next === applied) return;

    const scroller = scrollElement;
    const anchored =
      scroller !== null &&
      !landing.active &&
      isPrepend({ previous: applied.rows, next: next.rows, keyOf }) &&
      (!applied.provenStart || scroller.scrollTop > scrollMargin);

    if (!anchored) {
      applied = next;
      return;
    }

    withPrependAnchor({
      virtualizer,
      ledger: virtualizer.ledger,
      mutate: () => {
        applied = next;
        flushSync();
      },
    });
  };

  const handOver = (scroller: HTMLElement, list: HTMLElement) => {
    flushSync();

    const margin = scrollMarginOf({ list, scroller });
    const measurements = flowMeasurements({ list, margin, indexOfKey });

    flushSync(() => {
      scrollMargin = margin;
      seed = { measurements, offset: scroller.scrollTop };
    });
  };

  const fetchEdge = (edge: "start" | "end") => {
    if (edge === "start") {
      void paging.fetchPreviousPage({ cancelRefetch: false });
      return;
    }

    void paging.fetchNextPage({ cancelRefetch: false });
  };

  $effect(() => {
    const next = run;
    if (next === untrack(() => applied)) return;

    queueMicrotask(() => apply(next));
  });

  $effect(() => {
    const scroller = scrollElement;
    const list = listElement;
    if (scroller === null || list === null || seed !== null) return;

    const frame = requestAnimationFrame(() => handOver(scroller, list));

    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    const scroller = scrollElement;
    const list = listElement;
    if (scroller === null || list === null) return;

    const tracker = { measured: false };
    const measure = () => {
      const previous = scrollMargin;
      const margin = scrollMarginOf({ list, scroller });
      const compensates = tracker.measured && !landing.active && scroller.scrollTop > previous;

      tracker.measured = true;
      if (margin === previous) return;

      if (compensates) {
        recordedScrollTo({
          ledger: virtualizer.ledger,
          element: scroller,
          target: scroller.scrollTop + margin - previous,
        });
      }
      scrollMargin = margin;
    };

    untrack(measure);
    const observer = new ResizeObserver(measure);
    observer.observe(scroller.firstElementChild ?? scroller);

    return () => observer.disconnect();
  });

  $effect(() => {
    const next = target;
    if (next === null || !virtual) return;

    untrack(() => {
      if (indexOfKey(next.key) >= 0) {
        landing.arrive(next);
        return;
      }

      const scroller = scrollElement;
      if (scroller !== null) {
        recordedScrollTo({ ledger: virtualizer.ledger, element: scroller, target: 0 });
      }
    });
  });

  $effect(() => {
    const scroller = virtualizer.scrollElement;
    if (scroller === null || landing.active) return;

    const { provenStart, provenEnd } = applied;
    const reach = scroller.clientHeight * PREFETCH_VIEWPORTS;
    const aboveStart = virtualizer.scrollOffset - scrollMargin;
    const belowEnd =
      scrollMargin + virtualizer.totalSize - virtualizer.scrollOffset - scroller.clientHeight;
    const wantsStart = !provenStart && startEdge === "idle" && aboveStart <= reach;
    const wantsEnd = !provenEnd && endEdge === "idle" && belowEnd <= reach;

    untrack(() => {
      if (wantsStart) fetchEdge("start");
      if (wantsEnd) fetchEdge("end");
    });
  });

  $effect(() => (scrollElement === null ? undefined : suppressOverflowAnchor(scrollElement)));

  const attachments = new Map<string, Attachment<HTMLElement>>();
  const attachmentFor = (key: string) => {
    const cached = attachments.get(key);
    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexOfKey(key));
    attachments.set(key, attachment);
    return attachment;
  };

  $effect(() => {
    const present = new Set(applied.rows.map(keyOf));

    untrack(() => {
      for (const key of [...attachments.keys()]) {
        if (!present.has(key)) attachments.delete(key);
      }
    });
  });
</script>

{#snippet edgeRegion(edge: "start" | "end", status: ViewerEdgeState)}
  <div
    class={[virtual && "absolute inset-x-0", "flex items-center justify-center"]}
    style:top={virtual ? `${edgeTop(edge)}px` : null}
    style:height="{EDGE_INSET_PX}px"
    data-viewer-edge={edge}
  >
    {#if status === "failed"}
      <Button variant="outline" size="sm" onclick={() => fetchEdge(edge)}>
        {m.common_actions_try_again()}
      </Button>
    {:else if status === "fetching" && spinner.current}
      <LoaderCircle
        class="size-5 animate-spin text-muted-foreground motion-reduce:animate-none"
        role="status"
        aria-label={m.common_status_loading()}
      />
    {/if}
  </div>
{/snippet}

<div
  bind:this={listElement}
  class="relative w-full shrink-0"
  style:height={virtual ? `${virtualizer.totalSize}px` : null}
  style:visibility={landing.active ? "hidden" : null}
  aria-busy={landing.active}
  data-viewer-list=""
  data-viewer-layout={virtual ? "virtual" : "flow"}
>
  {#if landing.active}
    <div
      class="sticky top-0 z-[1] overflow-hidden"
      style:visibility="visible"
      style:height="{Math.min(
        scrollElement?.clientHeight ?? virtualizer.totalSize,
        virtualizer.totalSize,
      )}px"
      aria-hidden="true"
      data-viewer-veil=""
    >
      {#if veilSkeleton.current}
        {@render skeleton()}
      {/if}
    </div>
  {/if}

  {#if !applied.provenStart}
    {@render edgeRegion("start", startEdge)}
  {/if}

  {#if !virtual && flowRange.from > 0}
    <div style:height="{flowRange.from * estimateSize}px" aria-hidden="true"></div>
  {/if}

  {#each slots as slot (slot.key)}
    <div
      id={idOf(slot.row)}
      class={[ROW_CLASS, slot.top !== null && "absolute inset-x-0"]}
      style:top={slot.top === null ? null : `${slot.top}px`}
      data-vrow-key={slot.key}
      data-permalink-target={landing.landedKey === slot.key ? "" : undefined}
      {@attach virtual && attachmentFor(slot.key)}
    >
      {@render row(
        slot.row,
        neighbourAt(applied, slot.index - 1),
        neighbourAt(applied, slot.index + 1),
      )}
    </div>
  {/each}

  {#if !virtual && flowRange.to < applied.rows.length}
    <div
      style:height="{(applied.rows.length - flowRange.to) * estimateSize}px"
      aria-hidden="true"
    ></div>
  {/if}

  {#if !applied.provenEnd}
    {@render edgeRegion("end", endEdge)}
  {/if}
</div>
