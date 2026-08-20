<script lang="ts">
  import * as Chart from "@reintersect/ui/charts";
  import { scaleBand, scalePoint } from "d3-scale";
  import { curveMonotoneX } from "d3-shape";
  import { AreaChart, BarChart, type ChartState, LineChart, PieChart } from "layerchart";
  import { cubicInOut } from "svelte/easing";
  import { enumAttr, numberAttr, stringAttr } from "$lib/components/agents/mdx/attrs";

  interface ChartPoint {
    label: string;
    value: number;
  }

  interface Props {
    props: Record<string, unknown>;
    token: { tokens?: readonly unknown[] };
  }

  const { props: attributes, token }: Props = $props();

  const CHART_KINDS = ["bar", "line", "area", "pie"] as const;
  const MAX_POINTS = 24;
  const MAX_SLICES = 5;
  const LABELED_POINTS_MAX = 8;
  const AXIS_LABELS_MAX = 8;

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null;

  const kind = $derived(enumAttr(CHART_KINDS, attributes.kind, "bar"));
  const title = $derived(stringAttr(attributes.title));
  const unit = $derived(stringAttr(attributes.unit));
  const seriesLabel = $derived(unit ?? title ?? "Value");

  const points = $derived(
    (token.tokens ?? [])
      .flatMap((child): ChartPoint[] => {
        if (!isRecord(child) || child.type !== "mdx" || child.tagName !== "Point") return [];

        const pointAttributes = isRecord(child.attributes) ? child.attributes : {};
        const label = stringAttr(pointAttributes.label) ?? "";
        const value = numberAttr(pointAttributes.value);

        return label.length === 0 || value === undefined || value < 0 ? [] : [{ label, value }];
      })
      .slice(0, MAX_POINTS),
  );

  const sliceColor = (index: number) => `var(--chart-${index + 1})`;

  const slices = $derived.by(() => {
    const named =
      points.length <= MAX_SLICES
        ? points
        : [
            ...points.slice(0, MAX_SLICES - 1),
            {
              label: "Other",
              value: points.slice(MAX_SLICES - 1).reduce((sum, point) => sum + point.value, 0),
            },
          ];

    return named.map((point, index) => ({ ...point, color: sliceColor(index) }));
  });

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

  const bandPadding = $derived.by(() => {
    if (points.length <= 2) return 0.6;
    if (points.length <= 4) return 0.4;

    return 0.25;
  });

  const xTicks = $derived.by(() => {
    if (points.length <= AXIS_LABELS_MAX) return undefined;

    const stride = Math.ceil(points.length / AXIS_LABELS_MAX);

    return points.filter((_, index) => index % stride === 0).map((point) => point.label);
  });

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
          <th scope="col">Label</th>
          <th scope="col">{unit ?? "Value"}</th>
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
