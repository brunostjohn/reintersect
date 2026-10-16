<script lang="ts">
  import type { ChartSeries } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { ChartEntry, PlotFrame } from "./types.ts";
  import { barBandPadding } from "@reintersect/tiptap/isomorphic/blockUiView";
  import ChartPattern from "./ChartPattern.svelte";

  interface Props {
    series: ReadonlyArray<ChartSeries>;
    entries: ReadonlyArray<ChartEntry>;
    frame: PlotFrame;
    valueLabels: ReadonlyArray<string> | undefined;
    tipOf: (seriesIndex: number, pointIndex: number) => string;
  }

  const { series, entries, frame, valueLabels, tipOf }: Props = $props();

  const uid = $props.id();

  const bands = $derived(series[0]?.points.length ?? 0);
  const padding = $derived(
    barBandPadding({ width: frame.right - frame.left, bands, seriesCount: series.length }),
  );
  const group = $derived(frame.band * (1 - padding));
  const slot = $derived(group / Math.max(1, series.length));
  const barWidth = $derived(Math.max(1, slot - (series.length > 1 ? 2 : 0)));

  const fillOf = (entry: ChartEntry, index: number) =>
    entry.identity.pattern === "solid" ? entry.color : `url(#${uid}-pattern-${index})`;
</script>

<defs>
  {#each entries as entry, index (entry.key)}
    {#if entry.identity.pattern !== "solid"}
      <ChartPattern
        id="{uid}-pattern-{index}"
        pattern={entry.identity.pattern}
        color={entry.color}
      />
    {/if}
  {/each}
</defs>

{#each series as line, seriesIndex (seriesIndex)}
  {@const entry = entries[seriesIndex]}
  {#if entry}
    <g data-series={entry.key} data-pattern={entry.identity.pattern}>
      {#each line.points as point, pointIndex (pointIndex)}
        {@const top = frame.y(point.value)}
        <rect
          x={frame.left + frame.band * pointIndex + (frame.band - group) / 2 + slot * seriesIndex}
          y={Math.min(top, frame.baseline)}
          width={barWidth}
          height={Math.max(1, Math.abs(frame.baseline - top))}
          rx="2"
          style:fill={fillOf(entry, seriesIndex)}
          style:stroke={entry.color}
          stroke-width={entry.identity.pattern === "solid" ? 0 : 1}
        >
          <title>{tipOf(seriesIndex, pointIndex)}</title>
        </rect>
      {/each}
    </g>
  {/if}
{/each}

{#if valueLabels !== undefined}
  {#each series[0]?.points ?? [] as point, pointIndex (pointIndex)}
    {@const top = frame.y(point.value)}
    <text
      x={frame.x(pointIndex)}
      y={point.value < 0 ? top + 12 : top - 4}
      text-anchor="middle"
      class="fill-foreground text-xs font-medium tabular-nums"
      data-value-label
    >
      {valueLabels[pointIndex]}
    </text>
  {/each}
{/if}
