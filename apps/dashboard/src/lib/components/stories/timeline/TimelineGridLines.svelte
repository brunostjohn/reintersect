<script module lang="ts">
  import { TIMELINE_PAN_LAYER_CLASS } from "./timelineLayout";

  const MINOR_DASH =
    "repeating-linear-gradient(to bottom, hsl(var(--border)) 0 3px, transparent 3px 7px)";

  const MAJOR_DASH =
    "repeating-linear-gradient(to bottom, hsl(var(--muted-foreground) / 0.3) 0 3px, transparent 3px 7px)";
</script>

<script lang="ts">
  import type { TimelineGridLine } from "./timelineTicks";

  interface Props {
    lines: ReadonlyArray<TimelineGridLine>;
    laneWidth: number;
    height: number;
    renderWidth: number;
  }

  const { lines, laneWidth, height, renderWidth }: Props = $props();
</script>

<div class="pointer-events-none sticky top-0 h-0">
  <div
    class="absolute left-0 top-0 overflow-x-clip"
    style:width="{laneWidth}px"
    style:height="{height}px"
    data-timeline-grid=""
  >
    <div class={TIMELINE_PAN_LAYER_CLASS} style:left="{-laneWidth}px" style:width="{renderWidth}px">
      {#each lines as line (line.at)}
        <span
          class="absolute inset-y-0 left-0 w-px"
          style:background-image={line.major ? MAJOR_DASH : MINOR_DASH}
          style:transform="translateX({Math.round(line.x)}px)"
          data-timeline-gridline={line.major ? "major" : "minor"}
          data-timeline-glide="move"
        ></span>
      {/each}
    </div>
  </div>
</div>
