<script lang="ts">
  import { TIMELINE_AXIS_HEIGHT, TIMELINE_PAN_LAYER_CLASS } from "./timelineLayout";

  interface Props {
    x: number | undefined;
    height: number;
    laneWidth: number;
    renderWidth: number;
  }

  const { x, height, laneWidth, renderWidth }: Props = $props();
</script>

{#if x !== undefined}
  <div
    class="pointer-events-none absolute left-0 z-30 h-0 overflow-x-clip"
    style:top="{TIMELINE_AXIS_HEIGHT}px"
    style:width="{laneWidth}px"
  >
    <div class={TIMELINE_PAN_LAYER_CLASS} style:left="{-laneWidth}px" style:width="{renderWidth}px">
      <span
        aria-hidden="true"
        class="pointer-events-none absolute left-0 top-0 w-px bg-foreground/45"
        style:height="{height}px"
        style:transform="translateX({x}px)"
        data-timeline-today=""
        data-timeline-glide="move"
      >
        <span class="absolute -top-[3px] left-[-2.5px] size-1.5 rounded-full bg-foreground"></span>
      </span>
    </div>
  </div>
{/if}
