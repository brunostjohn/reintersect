<script module lang="ts">
  const RESTING_RUNWAY_PX = 800;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { TableItem } from "./tableRows";
  import {
    measureRow,
    provideRowUpgrades,
    provideRowVisibility,
    ROW_INTERACTIVE_OVERSCAN,
    RunesVirtualizer,
    ScrollCalm,
  } from "@reintersect/zero-virtual-list";

  interface Props {
    items: ReadonlyArray<TableItem>;
    getScrollElement: () => HTMLElement | null;
    itemSize: number;
    scrollMargin?: number;
    tableRow: Snippet<[item: TableItem, index: number]>;
  }

  const { items, getScrollElement, itemSize, scrollMargin = 0, tableRow }: Props = $props();

  const scrollCalm = new ScrollCalm({ getElement: () => getScrollElement() });
  provideRowUpgrades(() => scrollCalm.calm);
  provideRowVisibility(ROW_INTERACTIVE_OVERSCAN, () => getScrollElement());

  const indexByKey = $derived(new Map(items.map(({ card }, index) => [card.postId, index])));

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLDivElement>(() => {
    const element = getScrollElement();
    const current = items;

    if (element === null) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: () => itemSize,
      getItemKey: (index: number) => current[index]?.card.postId ?? index,
      overscan: Math.ceil(RESTING_RUNWAY_PX / itemSize),
      scrollMargin,
    };
  });

  const measured = new Map<string, Attachment<HTMLDivElement>>();

  const measureFor = (key: string) => {
    const cached = measured.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);

    measured.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of [...measured.keys()]) {
      if (!indexByKey.has(key)) measured.delete(key);
    }
  });
</script>

<div class="relative w-full" style:height="{virtualizer.totalSize}px" data-table-fallback="">
  {#each virtualizer.items as entry (entry.key)}
    {@const item = items[entry.index]}
    {#if item !== undefined}
      <div
        class="absolute inset-x-0"
        style:top="{entry.start - scrollMargin}px"
        data-index={entry.index}
        {@attach measureFor(item.card.postId)}
      >
        {@render tableRow(item, entry.index)}
      </div>
    {/if}
  {/each}
</div>
