<script module lang="ts">
  import {
    edgeCuts,
    spanGeometry,
    stickyTitleTransform,
    TIMELINE_BAR_HEIGHT,
    TIMELINE_BAR_TOP,
    TIMELINE_PAN_LAYER_CLASS,
    TIMELINE_ROW_HEIGHT,
    TIMELINE_TITLE_HEIGHT,
    TIMELINE_TITLE_MAX_WIDTH,
    TIMELINE_TITLE_TOP,
  } from "./timelineLayout";

  const TITLE_LINE_PX = 12;

  const TITLE_Y = TIMELINE_TITLE_TOP + (TIMELINE_TITLE_HEIGHT - TITLE_LINE_PX) / 2;

  const SKELETON_SPANS = [
    { startDaysAgo: 46, endDaysAgo: 0, title: "w-36" },
    { startDaysAgo: 140, endDaysAgo: 0, title: "w-28" },
    { startDaysAgo: 12, endDaysAgo: 0, title: "w-40" },
    { startDaysAgo: 64, endDaysAgo: 21, title: "w-24" },
    { startDaysAgo: 27, endDaysAgo: 0, title: "w-32" },
    { startDaysAgo: 5, endDaysAgo: 0, title: "w-28" },
    { startDaysAgo: 88, endDaysAgo: 38, title: "w-36" },
    { startDaysAgo: 33, endDaysAgo: 9, title: "w-24" },
  ] as const;
</script>

<script lang="ts">
  import type { TimelineScale } from "./timelineScale";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import { Array } from "effect";
  import { edgeFadeMask } from "./timelinePaint";
  import { TIMELINE_DAY_MS } from "./timelineScale";

  interface Props {
    scale: TimelineScale;
    laneWidth: number;
    now: number;
  }

  const { scale, laneWidth, now }: Props = $props();

  const renderWidth = $derived(scale.range()[1]);
  const rows = $derived(
    Array.map(SKELETON_SPANS, (span, index) => {
      const bar = spanGeometry({
        start: now - span.startDaysAgo * TIMELINE_DAY_MS,
        end: now - span.endDaysAgo * TIMELINE_DAY_MS,
        scale,
      });

      return {
        index,
        bar,
        title: span.title,
        fade: edgeFadeMask(edgeCuts({ bar, momentsX: [], laneWidth })),
      };
    }),
  );
</script>

<div
  role="status"
  aria-busy="true"
  aria-label={m.stories_timeline_loading()}
  class="flex flex-col"
  data-timeline-skeleton=""
>
  {#each rows as row (row.index)}
    <div
      class="relative"
      style:height="{TIMELINE_ROW_HEIGHT}px"
      data-timeline-skeleton-row={row.index}
    >
      <span
        class="absolute inset-y-0 left-0 overflow-x-clip"
        style:width="{laneWidth}px"
        style:mask-image={row.fade}
      >
        <span
          class={TIMELINE_PAN_LAYER_CLASS}
          style:left="{-laneWidth}px"
          style:width="{renderWidth}px"
        >
          <Skeleton
            tag="span"
            class="absolute block rounded-full"
            style="left: {row.bar.x}px; width: {row.bar.width}px; top: {TIMELINE_BAR_TOP}px; height: {TIMELINE_BAR_HEIGHT}px"
            data-timeline-skeleton-bar=""
            data-timeline-glide="stretch"
          />
        </span>
      </span>

      <span
        class="pointer-events-none absolute left-0 overflow-x-clip"
        style:width="{laneWidth}px"
        style:top="{TITLE_Y}px"
        style:height="{TITLE_LINE_PX}px"
      >
        <span
          class="absolute left-0 top-0 flex h-full w-max will-change-transform"
          style:max-width={TIMELINE_TITLE_MAX_WIDTH}
          style:transform={stickyTitleTransform({ bar: row.bar, laneWidth })}
          data-timeline-glide="move"
        >
          <Skeleton tag="span" class={cn("block h-3 rounded-full", row.title)} />
        </span>
      </span>
    </div>
  {/each}
</div>
