<script module lang="ts">
  import type { TimelineAxisTicks, TimelinePeriod } from "./timelineTicks";
  import { TIMELINE_PAN_LAYER_CLASS } from "./timelineLayout";
  import { TIMELINE_RENDER_SPANS } from "./timelineScale";

  const PERIOD_INSET_PX = 6;

  const GUTTER_FADE = "linear-gradient(to right, transparent, black var(--timeline-gutter, 0px))";

  interface PeriodTransformOptions {
    readonly period: TimelinePeriod;
    readonly laneWidth: number;
  }

  const periodTransform = ({ period, laneWidth }: PeriodTransformOptions) => {
    const base = period.x + PERIOD_INSET_PX;
    const stuck = `calc(${laneWidth - base}px + var(--timeline-gutter, 0px) - var(--timeline-pan, 0px))`;
    const room = `calc(${period.span - PERIOD_INSET_PX * 2}px - 100%)`;

    return `translate3d(calc(${base}px + clamp(0px, ${stuck}, ${room})), 0, 0)`;
  };
</script>

<script lang="ts">
  interface Props {
    axis: TimelineAxisTicks;
    width: number;
  }

  const { axis, width }: Props = $props();
</script>

<div
  class="relative h-full overflow-x-clip"
  style:width="{width}px"
  style:mask-image={GUTTER_FADE}
  aria-hidden="true"
  data-timeline-axis=""
>
  <div
    class={TIMELINE_PAN_LAYER_CLASS}
    style:left="{-width}px"
    style:width="{width * TIMELINE_RENDER_SPANS}px"
  >
    {#each axis.periods as period (period.at)}
      <span
        class="absolute left-0 top-0 flex h-6 items-end whitespace-nowrap text-xs font-medium leading-4 text-foreground/80"
        style:transform={periodTransform({ period, laneWidth: width })}
        data-timeline-period={period.at}
        data-timeline-glide="move"
      >
        {period.label}
      </span>
    {/each}

    {#each axis.ticks as tick (tick.at)}
      <span
        class={tick.label === undefined
          ? "absolute bottom-0 left-0 h-1 w-px bg-border"
          : "absolute bottom-0 left-0 h-1.5 w-px bg-border"}
        style:transform="translateX({tick.x}px)"
        data-timeline-glide="move"
      ></span>

      {#if tick.label !== undefined}
        <span
          class="absolute bottom-1.5 left-0 flex h-[18px] items-center whitespace-nowrap pl-1 text-[11px] font-medium leading-4 tabular-nums text-muted-foreground"
          style:transform="translateX({tick.x}px)"
          data-timeline-tick={tick.at}
          data-timeline-glide="move"
        >
          {tick.label}
        </span>
      {/if}
    {/each}
  </div>
</div>
