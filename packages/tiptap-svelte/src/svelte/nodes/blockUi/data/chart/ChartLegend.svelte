<script lang="ts">
  import type { LegendEntry, LegendMark } from "./types.ts";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import ChartLegendMark from "./ChartLegendMark.svelte";

  interface Props {
    entries: ReadonlyArray<LegendEntry>;
    mark: LegendMark;
  }

  const { entries, mark }: Props = $props();
</script>

<ul class={cn("m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0", BLOCK_UI_TYPE.meta)}>
  {#each entries as entry, index (index)}
    <li class="inline-flex min-w-0 max-w-full items-center gap-1.5" data-legend-entry>
      <ChartLegendMark {mark} color={entry.color} identity={entry.identity} />
      <BlockUiLabel labelRole="column" text={entry.label} />
      {#if entry.value !== undefined}
        <span class="shrink-0 text-foreground tabular-nums">{entry.value}</span>
      {/if}
      {#if entry.share !== undefined}
        <span class="shrink-0 tabular-nums">{entry.share}</span>
      {/if}
    </li>
  {/each}
</ul>
