<script lang="ts">
  import type { ChartSeries, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    id: string;
    title: string;
    series: ReadonlyArray<ChartSeries>;
    labels: ReadonlyArray<string>;
    display: NumberDisplay;
    visible: boolean;
  }

  const { id, title, series, labels, display, visible }: Props = $props();

  const hydration = useContentHydration();

  const exact = (value: number | undefined) =>
    value === undefined
      ? ""
      : formatBlockNumber({ ...display, value, density: "full", hydrated: hydration.current })
          .exact;
</script>

<table
  {id}
  class={cn(
    visible ? "w-full border-separate border-spacing-0 tabular-nums" : "sr-only",
    BLOCK_UI_TYPE.meta,
  )}
  data-chart-table
>
  <caption class="sr-only">
    {title}
  </caption>
  <thead>
    <tr>
      <th scope="col" class="border-b border-foreground/10 py-1.5 pe-3 text-start font-medium">
        {m.integration_blocks_data_chart_label_column()}
      </th>
      {#each series as entry, index (index)}
        <th scope="col" class="border-b border-foreground/10 py-1.5 ps-3 text-end font-medium">
          {entry.name}
        </th>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each labels as label, row (row)}
      <tr>
        <th scope="row" class="py-1 pe-3 text-start font-normal">{label}</th>
        {#each series as entry, index (index)}
          <td class="py-1 ps-3 text-end text-foreground">{exact(entry.points[row]?.value)}</td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
