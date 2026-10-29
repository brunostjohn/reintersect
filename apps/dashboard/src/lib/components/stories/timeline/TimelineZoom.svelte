<script lang="ts">
  import type { TimelineZoomLevel } from "./timelineScale";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { viewPillClass } from "$lib/components/circleChat/primitives/viewControls";
  import { ZOOM_LEVELS } from "./timelineScale";

  interface Props {
    zoom: TimelineZoomLevel | undefined;
    onzoom: (zoom: TimelineZoomLevel) => void;
    class?: string;
  }

  const { zoom, onzoom, class: className }: Props = $props();
</script>

<fieldset
  aria-label={m.stories_timeline_zoom_label()}
  class={cn("flex items-center gap-0.5", className)}
  data-timeline-zoom=""
>
  {#each ZOOM_LEVELS as level (level)}
    <button
      type="button"
      class={viewPillClass(zoom === level)}
      aria-pressed={zoom === level}
      data-zoom={level}
      onclick={() => onzoom(level)}
    >
      {m.stories_timeline_zoom({ zoom: level })}
    </button>
  {/each}
</fieldset>
