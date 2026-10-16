<script lang="ts">
  import type { ChartSeries } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { ChartEntry, PlotFrame } from "./types.ts";
  import { MARKED_POINTS_MAX } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Array, Option, pipe } from "effect";
  import ChartMarkerShape from "./ChartMarkerShape.svelte";
  import { areaPath, END_LABEL_GAP, linePath, spreadLabels } from "./plot.ts";

  interface Props {
    kind: "line" | "area";
    series: ReadonlyArray<ChartSeries>;
    entries: ReadonlyArray<ChartEntry>;
    frame: PlotFrame;
    endLabels: boolean;
    tipOf: (seriesIndex: number, pointIndex: number) => string;
  }

  const { kind, series, entries, frame, endLabels, tipOf }: Props = $props();

  const lines = $derived(
    Array.map(series, ({ points }) =>
      Array.map(points, ({ value }, index) => ({ x: frame.x(index), y: frame.y(value) })),
    ),
  );
  const marked = $derived((series[0]?.points.length ?? 0) <= MARKED_POINTS_MAX);
  const spread = $derived(
    endLabels
      ? spreadLabels({
          labels: Array.filterMap(lines, (points, index) =>
            pipe(
              Option.all([Array.last(points), Array.get(entries, index)]),
              Option.map(([last, entry]) => ({ key: entry.key, y: last.y })),
            ),
          ),
          top: frame.top,
          bottom: frame.bottom,
        })
      : [],
  );
  const labelled = $derived(
    Array.filterMap(spread, ({ key, y }) =>
      Option.map(
        Array.findFirst(entries, (entry) => entry.key === key),
        (entry) => ({ entry, y }),
      ),
    ),
  );
</script>

{#each lines as points, seriesIndex (seriesIndex)}
  {@const entry = entries[seriesIndex]}
  {#if entry}
    <g data-series={entry.key} data-dash={entry.identity.dash}>
      {#if kind === "area"}
        <path
          d={areaPath({ points, baseline: frame.baseline })}
          style:fill={entry.color}
          fill-opacity="0.1"
        />
      {/if}
      <path
        d={linePath(points)}
        fill="none"
        style:stroke={entry.color}
        stroke-width="2"
        stroke-dasharray={entry.identity.dashArray}
        stroke-linecap={entry.identity.dash === "dotted" ? "round" : "butt"}
        stroke-linejoin="round"
        data-line
      />
      {#each points as point, pointIndex (pointIndex)}
        {#if marked || pointIndex === points.length - 1}
          <ChartMarkerShape
            marker={entry.identity.marker}
            x={point.x}
            y={point.y}
            color={entry.color}
            tip={tipOf(seriesIndex, pointIndex)}
          />
        {/if}
      {/each}
    </g>
  {/if}
{/each}

{#each labelled as { entry, y } (entry.key)}
  <text
    x={frame.right + END_LABEL_GAP}
    {y}
    dy="0.32em"
    style:fill={entry.color}
    class="text-xs font-medium"
    data-end-label={entry.key}
  >
    {entry.label}
  </text>
{/each}
