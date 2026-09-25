<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import * as Chart from "@reintersect/ui/charts";
  import { scaleBand, scalePoint } from "d3-scale";
  import { curveMonotoneX } from "d3-shape";
  import { AreaChart, BarChart, type ChartState, LineChart, PieChart } from "layerchart";
  import { cubicInOut } from "svelte/easing";
  import { enumAttr, stringAttr } from "$lib/components/agents/mdx/attrs";
  import {
    CHART_KINDS,
    type ChartPoint,
    chartAxisTicks,
    chartBandPadding,
    chartPointsFrom,
    chartSlicesFrom,
    LABELED_POINTS_MAX,
  } from "./chartData";

  interface Props {
    props: Record<string, unknown>;
    token: { tokens?: readonly unknown[] };
  }

  const { props: attributes, token }: Props = $props();

  const kind = $derived(enumAttr(CHART_KINDS, attributes.kind, "bar"));
  const title = $derived(stringAttr(attributes.title));
  const unit = $derived(stringAttr(attributes.unit));
  const seriesLabel = $derived(unit ?? title ?? m.agents_mdx_chart_value_column());

  const points = $derived(chartPointsFrom(token.tokens));
  const slices = $derived(chartSlicesFrom(points));

  const config = $derived({
    value: { label: seriesLabel, color: "var(--chart-1)" },
  } satisfies Chart.ChartConfig);

  const series = $derived([{ key: "value", label: seriesLabel, color: "var(--chart-1)" }]);

  const formatValue = (value: number) => value.toLocaleString();

  const labels = $derived(
    points.length <= LABELED_POINTS_MAX
      ? { placement: "outside" as const, offset: 6, format: formatValue }
      : false,
  );

  const bandPadding = $derived(chartBandPadding(points.length));
  const xTicks = $derived(chartAxisTicks(points));

  let context = $state<ChartState<ChartPoint>>();
</script>

{#if points.length > 0}
  <figure class="@container mx-0 my-3">
    {#if title !== undefined || unit !== undefined}
      <figcaption class="mb-2 flex items-baseline justify-between gap-2">
        <span class="text-foreground min-w-0 truncate text-sm font-medium">{title ?? ""}</span>
        {#if unit}
          <span class="text-muted-foreground shrink-0 text-xs">{unit}</span>
        {/if}
      </figcaption>
    {/if}
    <Chart.Container
      {config}
      class={kind === "pie" ? "mx-auto aspect-square max-h-[220px]" : "h-56 w-full"}
    >
      {#if kind === "bar"}
        <BarChart
          bind:context
          data={points}
          xScale={scaleBand().padding(bandPadding)}
          x="label"
          axis="x"
          {series}
          {labels}
          props={{
            bars: {
              stroke: "none",
              rounded: "top",
              radius: 6,
              initialY: context?.height,
              initialHeight: 0,
              motion: {
                x: { type: "tween", duration: 500, easing: cubicInOut },
                width: { type: "tween", duration: 500, easing: cubicInOut },
                height: { type: "tween", duration: 500, easing: cubicInOut },
                y: { type: "tween", duration: 500, easing: cubicInOut },
              },
            },
            xAxis: { ticks: xTicks },
            highlight: { area: { fill: "none" } },
          }}
        >
          {#snippet tooltip()}
            <Chart.Tooltip hideLabel />
          {/snippet}
        </BarChart>
      {:else if kind === "line"}
        <LineChart
          data={points}
          x="label"
          axis="x"
          xScale={scalePoint().padding(0)}
          yBaseline={null}
          yNice
          {series}
          {labels}
          points={{ r: 3 }}
          props={{
            spline: { curve: curveMonotoneX, motion: "tween", strokeWidth: 2 },
            xAxis: { ticks: xTicks },
            highlight: { points: { r: 4 } },
          }}
        >
          {#snippet tooltip()}
            <Chart.Tooltip hideLabel />
          {/snippet}
        </LineChart>
      {:else if kind === "area"}
        <AreaChart
          data={points}
          x="label"
          axis="x"
          xScale={scalePoint().padding(0)}
          {series}
          {labels}
          props={{
            area: {
              curve: curveMonotoneX,
              fillOpacity: 0.08,
              line: { class: "stroke-2" },
              motion: "tween",
            },
            xAxis: { ticks: xTicks },
          }}
        >
          {#snippet tooltip()}
            <Chart.Tooltip indicator="line" />
          {/snippet}
        </AreaChart>
      {:else}
        <PieChart
          data={slices}
          key="label"
          value="value"
          c="color"
          cRange={slices.map((slice) => slice.color)}
          innerRadius={0.62}
          cornerRadius={4}
          padAngle={0.02}
          props={{ pie: { motion: "tween" } }}
          legend
        >
          {#snippet tooltip()}
            <Chart.Tooltip nameKey="label" hideLabel />
          {/snippet}
        </PieChart>
      {/if}
    </Chart.Container>
    <table class="sr-only">
      {#if title}
        <caption>
          {title}
        </caption>
      {/if}
      <thead>
        <tr>
          <th scope="col">{m.agents_mdx_chart_label_column()}</th>
          <th scope="col">{unit ?? m.agents_mdx_chart_value_column()}</th>
        </tr>
      </thead>
      <tbody>
        {#each kind === "pie" ? slices : points as point, index (index)}
          <tr>
            <th scope="row">{point.label}</th>
            <td>{point.value}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </figure>
{/if}
