<script lang="ts">
  import type { NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import {
    formatBlockNumber,
    SPARKLINE_HEIGHT,
    SPARKLINE_WIDTH,
    sparklinePath,
    sparklinePoints,
  } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";

  interface Props {
    values: ReadonlyArray<number>;
    display: NumberDisplay;
  }

  const { values, display }: Props = $props();

  const hydration = useContentHydration();

  const points = $derived(sparklinePoints(values));
  const last = $derived(points.at(-1));
  const formatted = (value: number) =>
    formatBlockNumber({ ...display, value, density: "full", hydrated: hydration.current }).text;
  const label = $derived(
    m.integration_blocks_data_metric_trend({
      first: formatted(values[0] ?? 0),
      last: formatted(values.at(-1) ?? 0),
    }),
  );
</script>

<svg
  class="shrink-0 overflow-visible text-tone-neutral"
  width={SPARKLINE_WIDTH}
  height={SPARKLINE_HEIGHT}
  viewBox="0 0 {SPARKLINE_WIDTH} {SPARKLINE_HEIGHT}"
  role="img"
  aria-label={label}
>
  <polyline
    points={sparklinePath(points)}
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
  {#if last}
    <circle cx={last.x} cy={last.y} r="2.5" class="fill-foreground" />
  {/if}
</svg>
