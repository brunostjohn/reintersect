<script lang="ts">
  import { Array } from "effect";
  import { arcPath, DONUT_INNER_RATIO, DONUT_SIZE_MAX, sliceAngles } from "./plot.ts";

  interface DonutSlice {
    readonly label: string;
    readonly share: number;
    readonly color: string;
    readonly tip: string;
  }

  interface Props {
    slices: ReadonlyArray<DonutSlice>;
  }

  const { slices }: Props = $props();

  const outer = DONUT_SIZE_MAX / 2 - 1;
  const inner = outer * DONUT_INNER_RATIO;

  const angles = $derived(sliceAngles(Array.map(slices, ({ share }) => share)));
</script>

<div class="flex w-full min-w-0 justify-center">
  <svg
    class="block aspect-square h-auto w-full"
    style:max-width="{DONUT_SIZE_MAX}px"
    viewBox="0 0 {DONUT_SIZE_MAX} {DONUT_SIZE_MAX}"
    aria-hidden="true"
    data-chart-plot
    data-donut
  >
    {#each slices as slice, index (slice.label)}
      {@const angle = angles[index]}
      {#if angle !== undefined && slice.share > 0}
        <path
          d={arcPath({
            center: DONUT_SIZE_MAX / 2,
            outer,
            inner,
            start: angle.start,
            end: angle.end,
          })}
          style:fill={slice.color}
          style:stroke="var(--thread-surface, hsl(var(--background)))"
          stroke-width="2"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
          data-slice={slice.label}
        >
          <title>{slice.tip}</title>
        </path>
      {/if}
    {/each}
  </svg>
</div>
