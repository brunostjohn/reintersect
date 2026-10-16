<script lang="ts">
  import type { ChartSeries, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
  import type { MeasureText } from "@reintersect/tiptap/isomorphic/blockUiView";
  import type { Attachment } from "svelte/attachments";
  import type { PlotFrame } from "./types.ts";
  import {
    chartLabels,
    chartSeriesConfig,
    formatBlockNumber,
    LABELED_BARS_MAX,
    valueLabelFits,
    xAxisLayout,
    yAxisLayout,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { Array, Number, Option, pipe } from "effect";
  import { untrack } from "svelte";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import { useBlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
  import { observeSize } from "#svelte/nodes/blockUi/primitives/sizeObserver.ts";
  import ChartBars from "./ChartBars.svelte";
  import ChartLines from "./ChartLines.svelte";
  import {
    axisTextMeasure,
    END_LABEL_GAP,
    END_LABEL_SHARE_MAX,
    estimateTextWidth,
    linearScale,
    PLOT_HEIGHT,
    PLOT_NOMINAL_WIDTH,
    PLOT_TOP,
    VALUE_LABEL_ROOM,
    X_AXIS_ROOM,
  } from "./plot.ts";

  interface Props {
    kind: "bar" | "line" | "area";
    series: ReadonlyArray<ChartSeries>;
    display: NumberDisplay;
  }

  const { kind, series, display }: Props = $props();

  const hydration = useContentHydration();
  const live = useBlockUiLive();

  let measuredWidth = $state(0);
  let measure = $state.raw<MeasureText>(estimateTextWidth);

  const width = $derived(measuredWidth > 0 ? measuredWidth : PLOT_NOMINAL_WIDTH);
  const entries = $derived(chartSeriesConfig(series));
  const labels = $derived(chartLabels(series));
  const values = $derived(
    Array.flatMap(series, ({ points }) => Array.map(points, ({ value }) => value)),
  );
  const yAxis = $derived(
    yAxisLayout({
      values,
      display,
      measure,
      hydrated: hydration.current,
      includeZero: kind !== "line",
    }),
  );
  const endLabels = $derived(
    kind !== "bar" &&
      Array.every(entries, ({ label }) =>
        valueLabelFits({ label, band: width * END_LABEL_SHARE_MAX, measure }),
      ),
  );
  const endRoom = $derived(
    endLabels
      ? Math.max(0, ...Array.map(entries, ({ label }) => measure(label))) + END_LABEL_GAP * 2
      : 0,
  );
  const left = $derived(yAxis.gutter);
  const right = $derived(Math.max(left + 1, width - endRoom));
  const xAxis = $derived(xAxisLayout({ labels, width: right - left, measure }));
  const formatted = (value: number, density: "full" | "axis") =>
    formatBlockNumber({ ...display, value, density, hydrated: hydration.current });
  const valueLabels = $derived(
    pipe(
      Option.liftPredicate(
        series,
        (shown) => kind === "bar" && shown.length === 1 && labels.length <= LABELED_BARS_MAX,
      ),
      Option.map((shown) =>
        Array.map(shown[0]?.points ?? [], ({ value }) => formatted(value, "axis").text),
      ),
      Option.filter((texts) =>
        Array.every(texts, (label) => valueLabelFits({ label, band: xAxis.band, measure })),
      ),
      Option.getOrUndefined,
    ),
  );
  const frame = $derived.by((): PlotFrame => {
    const top = PLOT_TOP + (valueLabels === undefined ? 0 : VALUE_LABEL_ROOM);
    const bottom = PLOT_HEIGHT - X_AXIS_ROOM;
    const y = linearScale({ domain: [yAxis.min, yAxis.max], range: [bottom, top] });

    return {
      left,
      right,
      top,
      bottom,
      band: xAxis.band,
      baseline: y(Number.clamp(0, { minimum: yAxis.min, maximum: yAxis.max })),
      x: (index) => left + xAxis.band * (index + 0.5),
      y,
    };
  });

  const tipOf = (seriesIndex: number, pointIndex: number) => {
    const line = series[seriesIndex];
    const point = line?.points[pointIndex];

    if (line === undefined || point === undefined) return "";

    const { exact } = formatted(point.value, "full");

    return series.length > 1
      ? `${point.label}, ${line.name}: ${exact}`
      : `${point.label}: ${exact}`;
  };

  const fitWidth: Attachment<HTMLElement> = (element) => {
    const read = () => {
      measuredWidth = element.clientWidth;
    };

    untrack(() => {
      measure = axisTextMeasure(element);
      read();
    });
    if (!live.current) return;

    return observeSize(element, read);
  };
</script>

<div class="w-full min-w-0" {@attach fitWidth}>
  <svg
    class="block w-full overflow-visible"
    aria-hidden="true"
    width="100%"
    height={PLOT_HEIGHT}
    viewBox="0 0 {width} {PLOT_HEIGHT}"
    data-chart-plot
    data-gutter={yAxis.gutter}
  >
    <g data-y-axis>
      {#each yAxis.ticks as tick (tick.value)}
        {@const y = frame.y(tick.value)}
        <line
          x1={left}
          x2={right}
          y1={y}
          y2={y}
          stroke-width="1"
          class={tick.value === 0 ? "stroke-foreground/25" : "stroke-foreground/10"}
        />
        <text
          x={left - 8}
          {y}
          dy="0.32em"
          text-anchor="end"
          class="fill-tone-neutral text-xs font-medium tabular-nums"
          data-y-tick
        >
          {tick.label}
        </text>
      {/each}
    </g>
    {#if kind === "bar"}
      <ChartBars {series} {entries} {frame} {valueLabels} {tipOf} />
    {:else}
      <ChartLines {kind} {series} {entries} {frame} {endLabels} {tipOf} />
    {/if}
    <g data-x-axis>
      {#each xAxis.ticks as tick (tick.index)}
        <text
          x={frame.x(tick.index)}
          y={frame.bottom + 16}
          text-anchor="middle"
          class="fill-tone-neutral text-xs font-medium"
          data-x-tick
        >
          {tick.label}
          {#if tick.truncated}
            <title>{tick.full}</title>
          {/if}
        </text>
      {/each}
    </g>
  </svg>
</div>
