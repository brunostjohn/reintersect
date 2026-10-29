<script module lang="ts">
  const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import * as Chart from "@reintersect/ui/charts";
  import { Array } from "effect";
  import { BarChart, Text, type TextProps } from "layerchart";
  import { getStoryActivityQuery } from "$lib/components/stories/storyOpenQueries";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    storyActivityBars,
    storyActivityFrom,
    storyActivityTickAnchor,
    storyActivityTickDays,
    storyActivityTotal,
  } from "./liveActivity";
  import { storyLiveState } from "./livePaging";
  import StoryLiveFrame from "./StoryLiveFrame.svelte";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  const from = storyActivityFrom(Date.now());

  const query = useZeroQuery(() => getStoryActivityQuery({ storyId, from }));

  const bars = $derived(storyActivityBars({ rows: query.current ?? [], from }));
  const total = $derived(storyActivityTotal(bars));
  const state = $derived(
    storyLiveState({
      count: total,
      complete: query.complete,
      failed: query.error !== undefined,
    }),
  );
  const points = $derived(
    Array.map(bars, ({ day, count }) => ({ label: DAY_FORMAT.format(day), count })),
  );
  const ticks = $derived(Array.map(storyActivityTickDays(bars), (day) => DAY_FORMAT.format(day)));
  const activeDays = $derived(Array.filter(points, ({ count }) => count > 0));
  const seriesLabel = $derived(m.stories_document_live_activity_count_column());
  const config = $derived({
    count: { label: seriesLabel, color: "var(--chart-1)" },
  } satisfies Chart.ChartConfig);
  const series = $derived([{ key: "count", label: seriesLabel, color: "var(--chart-1)" }]);
</script>

{#snippet edgeTick({ props, index }: { props: TextProps; index: number })}
  <Text {...props} textAnchor={storyActivityTickAnchor({ index, count: ticks.length })} />
{/snippet}

<StoryLiveFrame
  kind="activity"
  title={m.stories_document_live_activity_title()}
  {state}
  onretry={() => query.refetch()}
>
  <figure class="m-0 pt-1">
    <Chart.Container {config} class="h-[104px] w-full">
      <BarChart
        data={points}
        x="label"
        axis="x"
        bandPadding={0.25}
        {series}
        props={{
          bars: { stroke: "none", rounded: "top", radius: 2 },
          xAxis: { ticks, tickLabel: edgeTick },
          highlight: { area: { fill: "none" } },
        }}
      >
        {#snippet tooltip()}
          <Chart.Tooltip />
        {/snippet}
      </BarChart>
    </Chart.Container>
    <table class="sr-only">
      <caption>
        {m.stories_document_live_activity_caption()}
      </caption>
      <thead>
        <tr>
          <th scope="col">{m.stories_document_live_activity_day_column()}</th>
          <th scope="col">{seriesLabel}</th>
        </tr>
      </thead>
      <tbody>
        {#each activeDays as point (point.label)}
          <tr>
            <th scope="row">{point.label}</th>
            <td>{point.count}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </figure>
</StoryLiveFrame>
