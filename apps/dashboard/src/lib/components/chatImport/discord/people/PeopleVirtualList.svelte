<script lang="ts" generics="Row">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui/utils";
  import { RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { PERSON_ROW_HEIGHT } from "./discordPeople";

  interface Props {
    rows: readonly Row[];
    keyOf: (row: Row) => string;
    label: string;
    row: Snippet<[Row]>;
    scroller?: Attachment<HTMLDivElement>;
    class?: string;
  }

  const { rows, keyOf, label, row, scroller: attachScroller, class: className }: Props = $props();

  const OVERSCAN = 8;

  let scroller = $state<HTMLDivElement>();

  const trackScroller = (node: HTMLDivElement) => {
    scroller = node;

    return () => {
      scroller = undefined;
    };
  };

  const rowSize = (index: number) => (index === 0 ? PERSON_ROW_HEIGHT : PERSON_ROW_HEIGHT + 1);

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;
    const current = rows;

    if (element === undefined) return null;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: rowSize,
      getItemKey: (index: number) => {
        const entry = current[index];

        return entry === undefined ? index : keyOf(entry);
      },
      overscan: OVERSCAN,
    };
  });
</script>

<div
  {@attach trackScroller}
  class={cn(
    "@container/people max-h-[min(60vh,30rem)] overflow-y-auto overscroll-contain",
    className,
  )}
  {@attach attachScroller}
>
  <ul aria-label={label} class="relative w-full" style:height="{virtualizer.totalSize}px">
    {#each virtualizer.items as item (item.key)}
      {@const entry = rows[item.index]}
      {#if entry !== undefined}
        <li
          class={cn("absolute inset-x-0", item.index > 0 && "border-t border-border/50")}
          style:top="{item.start}px"
          style:height="{item.size}px"
          aria-setsize={rows.length}
          aria-posinset={item.index + 1}
        >
          {@render row(entry)}
        </li>
      {/if}
    {/each}
  </ul>
</div>
