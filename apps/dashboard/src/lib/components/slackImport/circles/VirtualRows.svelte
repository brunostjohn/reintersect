<script module lang="ts">
  export interface VirtualRow {
    readonly key: string;
    readonly size: number;
  }
</script>

<script lang="ts" generics="Row extends VirtualRow">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui";
  import { measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { ListOrigin, pageScrollIO } from "./pageScroll.svelte";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    rows: readonly Row[];
    label: string;
    row: Snippet<[Row]>;
    class?: string;
  }

  const { rows, label, row, class: className }: Props = $props();

  const workbench = useWorkbench();

  const OVERSCAN = 8;

  let scroller = $state<HTMLDivElement>();
  let list = $state<HTMLUListElement>();

  const indexByKey = $derived(new Map(rows.map(({ key }, index) => [key, index])));
  const page = $derived(workbench.page.detail);
  const origin = new ListOrigin(
    () => page,
    () => list,
  );
  const margin = $derived(page === null ? 0 : origin.current);

  const virtualizer = new RunesVirtualizer<HTMLElement, HTMLLIElement>(() => {
    const own = scroller;
    const external = page;
    const scrollMargin = margin;
    const current = rows;

    if (own === undefined || workbench.page.waiting) return null;

    const element = external ?? own;

    return {
      count: current.length,
      getScrollElement: () => element,
      estimateSize: (index: number) => current[index]?.size ?? 40,
      getItemKey: (index: number) => current[index]?.key ?? index,
      overscan: OVERSCAN,
      paddingStart: 4,
      paddingEnd: 8,
      scrollMargin,
      ...(external === null ? {} : pageScrollIO(external)),
    };
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (key: string) => {
    const cached = attachments.get(key);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexByKey.get(key) ?? -1);
    attachments.set(key, attachment);

    return attachment;
  };

  $effect(() => {
    for (const key of [...attachments.keys()]) {
      if (!indexByKey.has(key)) attachments.delete(key);
    }
  });
</script>

<div
  bind:this={scroller}
  class={cn(
    "@container/rows lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain",
    className,
  )}
>
  <ul
    bind:this={list}
    aria-label={label}
    class="relative w-full"
    style:height="{virtualizer.totalSize}px"
  >
    {#each virtualizer.items as item (item.key)}
      {@const entry = rows[item.index]}
      {#if entry !== undefined}
        <li
          class="absolute inset-x-0"
          style:top="{item.start - margin}px"
          {@attach measureFor(entry.key)}
        >
          {@render row(entry)}
        </li>
      {/if}
    {/each}
  </ul>
</div>
