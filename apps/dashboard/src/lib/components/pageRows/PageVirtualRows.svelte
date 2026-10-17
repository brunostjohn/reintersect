<script module lang="ts">
  const FALLBACK_ROW_PX = 40;

  const HEIGHT_ANIMATIONS: ReadonlySet<string> = new Set([
    "accordion-down",
    "accordion-up",
    "collapsible-down",
    "collapsible-up",
  ]);
</script>

<script lang="ts" generics="Row">
  import type { Range, VirtualizerOptions } from "@reintersect/virtual-svelte";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui/utils";
  import { defaultRangeExtractor, measureRow, RunesVirtualizer } from "@reintersect/virtual-svelte";
  import { Array, Option, Order } from "effect";
  import { on } from "svelte/events";
  import { ListOrigin, pageScrollIO } from "./pageScroll.svelte";

  interface Props {
    rows: ReadonlyArray<Row>;
    key: (row: Row) => string;
    estimate: (row: Row) => number;
    row: Snippet<[Row, number]>;
    scroller: HTMLElement | null | undefined;
    label?: string;
    pinned?: ReadonlyArray<string>;
    overscan?: number;
    paddingStart?: number;
    paddingEnd?: number;
    class?: string;
  }

  const {
    rows,
    key,
    estimate,
    row,
    scroller,
    label,
    pinned = [],
    overscan = 8,
    paddingStart = 0,
    paddingEnd = 0,
    class: className,
  }: Props = $props();

  type MeasureElement = NonNullable<
    VirtualizerOptions<HTMLElement, HTMLLIElement>["measureElement"]
  >;

  const measureShown: MeasureElement = (element, entry, instance) => {
    const box = entry?.borderBoxSize[0];
    const size = box === undefined ? element.offsetHeight : Math.round(box.blockSize);

    if (size > 0) return size;

    return instance.measurementsCache[instance.indexFromElement(element)]?.size ?? size;
  };

  let list = $state<HTMLUListElement>();

  const keys = $derived(Array.map(rows, key));
  const indexByKey = $derived(
    new Map(Array.map(keys, (rowKey, index) => [rowKey, index] as const)),
  );
  const pinnedIndexes = $derived(
    Array.filterMap(pinned, (rowKey) => Option.fromNullable(indexByKey.get(rowKey))),
  );
  const origin = new ListOrigin(
    () => scroller ?? null,
    () => list,
  );
  const margin = $derived(origin.current);

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = rows;
    const currentKeys = keys;
    const sizeOf = estimate;
    const kept = pinnedIndexes;
    const scrollMargin = margin;

    if (element === null || element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: (index: number) =>
        Option.match(Array.get(current, index), {
          onNone: () => FALLBACK_ROW_PX,
          onSome: sizeOf,
        }),
      getItemKey: (index: number) => currentKeys[index] ?? index,
      measureElement: measureShown,
      overscan,
      paddingStart,
      paddingEnd,
      scrollMargin,
      ...(kept.length === 0
        ? {}
        : {
            rangeExtractor: (range: Range) =>
              Array.sort(Array.union(defaultRangeExtractor(range), kept), Order.number),
          }),
      ...pageScrollIO(element),
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (rowKey: string) => {
    const cached = attachments.get(rowKey);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(rowKey) ?? -1);
    attachments.set(rowKey, attachment);

    return attachment;
  };

  $effect(() => {
    for (const rowKey of [...attachments.keys()]) {
      if (!indexByKey.has(rowKey)) attachments.delete(rowKey);
    }
  });

  $effect(() => {
    const element = scroller;

    if (element === null || element === undefined) return;

    return on(element, "animationend", ({ animationName }) => {
      if (HEIGHT_ANIMATIONS.has(animationName)) origin.measure();
    });
  });
</script>

<ul
  bind:this={list}
  aria-label={label}
  class={cn("relative w-full", className)}
  style:height="{virtualizer.totalSize}px"
>
  {#each virtualizer.items as item (item.key)}
    {@const entry = rows[item.index]}
    {@const rowKey = keys[item.index]}
    {#if entry !== undefined && rowKey !== undefined}
      <li
        class="absolute inset-x-0"
        style:top="{item.start - margin}px"
        data-vrow-key={rowKey}
        {@attach measureFor(rowKey)}
      >
        {@render row(entry, item.index)}
      </li>
    {/if}
  {/each}
</ul>
