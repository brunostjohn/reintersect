<script lang="ts">
  import type { TimelineBar } from "./timelineLayout";
  import type { TimelineScale } from "./timelineScale";
  import type { TimelineMoment } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { untrack } from "svelte";
  import TimelineMomentGlyph from "./TimelineMomentGlyph.svelte";
  import {
    clusterMoments,
    momentLabelRooms,
    TIMELINE_BAR_HEIGHT,
    TIMELINE_BAR_TOP,
    TIMELINE_MOMENT_GAP_PX,
  } from "./timelineLayout";
  import { warmthBackground, warmthStops } from "./timelinePaint";

  interface Props {
    moments: ReadonlyArray<TimelineMoment> | undefined;
    scale: TimelineScale;
    laneWidth: number;
    bar: TimelineBar;
  }

  const { moments, scale, laneWidth, bar }: Props = $props();

  const fadesIn = untrack(() => moments === undefined);

  const clusters = $derived(
    moments === undefined
      ? []
      : clusterMoments({ moments, scale, minGapPx: TIMELINE_MOMENT_GAP_PX }),
  );
  const markers = $derived(Array.zip(clusters, momentLabelRooms(clusters)));
  const decisionsX = $derived(
    Array.filterMap(moments ?? [], (moment) =>
      moment.kind === "decision" ? Option.some(scale(moment.at)) : Option.none(),
    ),
  );
  const warmth = $derived(warmthBackground(warmthStops({ decisionsX, bar })));
  const inView = $derived(
    Array.reduce(
      Array.filter(clusters, ({ x }) => x >= laneWidth && x <= laneWidth * 2),
      0,
      (total, cluster) => total + cluster.count,
    ),
  );
</script>

{#if moments !== undefined}
  <span
    aria-hidden="true"
    class={cn("pointer-events-none absolute inset-0", fadesIn && "timeline-moments-enter")}
    data-timeline-moments=""
  >
    {#if warmth !== undefined}
      <span
        class={cn("absolute origin-left rounded-full", PHASE_TONES.decided)}
        style:left="{bar.x}px"
        style:width="{bar.width}px"
        style:top="{TIMELINE_BAR_TOP}px"
        style:height="{TIMELINE_BAR_HEIGHT}px"
        style:background-image={warmth}
        data-timeline-warmth=""
        data-timeline-glide="stretch"
      ></span>
    {/if}

    {#each markers as [cluster, room] (cluster.key)}
      <TimelineMomentGlyph {cluster} {room} />
    {/each}
  </span>

  {#if inView > 0}
    <span class="sr-only">{m.stories_timeline_moments_summary({ count: inView })}</span>
  {/if}
{/if}

<style>
  .timeline-moments-enter {
    animation: timeline-moments-in 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
  }

  @keyframes timeline-moments-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .timeline-moments-enter {
      animation-duration: 120ms;
      animation-timing-function: ease;
    }
  }
</style>
