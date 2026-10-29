<script module lang="ts">
  import type { ChartAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { LegendMark } from "./types.ts";

  const LEGEND_MARKS = {
    bar: "bar",
    line: "line",
    area: "line",
    donut: "slice",
  } as const satisfies { readonly [Kind in ChartAttrs["kind"]]: LegendMark };
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { LegendEntry } from "./types.ts";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import {
    chartDataState,
    chartLabels,
    chartSeriesConfig,
    donutSlices,
    formatBlockNumber,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import OverflowScroller from "#svelte/nodes/blockUi/data/OverflowScroller.svelte";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import {
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";
  import ChartDonut from "./ChartDonut.svelte";
  import ChartLegend from "./ChartLegend.svelte";
  import ChartPlot from "./ChartPlot.svelte";
  import ChartTable from "./ChartTable.svelte";

  interface Props {
    attrs: Pick<ChartAttrs, "kind" | "title" | "format" | "unit" | "currency" | "series">;
    aside?: Snippet;
  }

  const { attrs, aside }: Props = $props();

  const hydration = useContentHydration();
  const uid = $props.id();

  let showing = $state(false);
  const display = $derived({ format: attrs.format, unit: attrs.unit, currency: attrs.currency });
  const empty = $derived(chartDataState(attrs.series) === "empty");
  const labels = $derived(chartLabels(attrs.series));
  const formatted = (value: number) =>
    formatBlockNumber({ ...display, value, density: "full", hydrated: hydration.current });
  const percent = (share: number) =>
    formatBlockNumber({ value: share, format: "percent", hydrated: hydration.current }).text;
  const slices = $derived(
    Array.map(
      donutSlices({ series: attrs.series, otherLabel: m.integration_blocks_data_chart_other() }),
      (slice) => ({
        ...slice,
        shown: formatted(slice.value).text,
        tip: `${slice.label}: ${formatted(slice.value).exact} (${percent(slice.share)})`,
      }),
    ),
  );
  const legend = $derived<ReadonlyArray<LegendEntry>>(
    attrs.kind === "donut"
      ? Array.map(slices, ({ label, color, shown, share }) => ({
          label,
          color,
          value: shown,
          share: percent(share),
        }))
      : chartSeriesConfig(attrs.series),
  );
  const legendShown = $derived(attrs.kind === "donut" || attrs.series.length > 1);
</script>

<figure class="notiptap m-0 flex min-w-0 flex-col gap-2" data-type="uiChart" data-kind={attrs.kind}>
  <figcaption class={cn("min-w-0", aside && "flex items-center gap-3")}>
    <BlockUiLabel
      id="{uid}-title"
      labelRole="title"
      text={attrs.title}
      class={cn(BLOCK_UI_TYPE.label, "text-foreground", aside && "flex-1")}
    />
    {@render aside?.()}
  </figcaption>
  {#if empty}
    <p class={cn(BLOCK_UI_TYPE.meta, "m-0")} data-chart-empty>
      {m.integration_blocks_data_chart_empty()}
    </p>
  {:else}
    {#if legendShown}
      <ChartLegend entries={legend} mark={LEGEND_MARKS[attrs.kind]} />
    {/if}
    <div class="min-w-0" aria-hidden="true">
      {#if attrs.kind === "donut"}
        <ChartDonut {slices} />
      {:else}
        <ChartPlot kind={attrs.kind} series={attrs.series} {display} />
      {/if}
    </div>
    <div class="flex min-w-0 flex-col items-start gap-2">
      <button
        type="button"
        class={cn(
          "-ms-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[13px] font-medium leading-[18px] text-foreground/80 transition-colors hover:bg-foreground/[0.06] hover:text-foreground [@media(pointer:coarse)]:h-9",
          BLOCK_UI_FOCUS_RING_CLASS,
        )}
        aria-expanded={showing}
        aria-controls="{uid}-data"
        onclick={() => (showing = !showing)}
      >
        {showing ? m.integration_blocks_data_chart_hide_data() : m.integration_blocks_data_chart_show_data()}
        <ChevronDown
          class={cn(
            "size-3.5 shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none",
            showing && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>
      <OverflowScroller labelledBy="{uid}-title">
        <ChartTable
          id="{uid}-data"
          title={attrs.title}
          series={attrs.series}
          {labels}
          {display}
          visible={showing}
        />
      </OverflowScroller>
    </div>
  {/if}
</figure>
