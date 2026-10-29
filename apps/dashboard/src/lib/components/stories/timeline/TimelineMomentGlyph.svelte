<script module lang="ts">
  import type { StoryMomentKind } from "@reintersect/effect/schema";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";
  import {
    TIMELINE_BAR_HEIGHT,
    TIMELINE_BAR_TOP,
    TIMELINE_LABEL_MIN_PX,
    TIMELINE_LABEL_TOP,
    TIMELINE_MOMENT_HIT_PX,
    TIMELINE_MOMENT_LABEL_LEAD_PX,
  } from "./timelineLayout";

  const HIT_TOP = TIMELINE_BAR_TOP + (TIMELINE_BAR_HEIGHT - TIMELINE_MOMENT_HIT_PX) / 2;

  const DIAMOND_TONES: Readonly<Record<StoryMomentKind, string>> = {
    decision: PHASE_TONES.decided,
    agreed: "text-foreground",
    call: "text-muted-foreground",
  };
</script>

<script lang="ts">
  import type { MomentCluster } from "./timelineLayout";
  import type { TimelineMoment, TimelineMomentMenuRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { timelineMomentKey, useTimelineMenu } from "./timelineMenuContext.svelte";

  interface Props {
    cluster: MomentCluster<TimelineMoment>;
    room: number;
  }

  const { cluster, room }: Props = $props();

  const menu = useTimelineMenu();

  const key = $derived(timelineMomentKey(cluster.key));
  const menuShown = $derived(menu.isOpenFor(key));
  const label = $derived(
    cluster.lead.title ?? m.stories_timeline_moment_kind({ kind: cluster.kind }),
  );

  const menuRow: TimelineMomentMenuRow = {
    kind: "moment",
    get moment() {
      return cluster.lead;
    },
  };

  $effect(() => menu.register(key, () => menuRow));
</script>

<span
  class="group/moment pointer-events-auto absolute left-0 flex items-center justify-center"
  style:top="{HIT_TOP}px"
  style:width="{TIMELINE_MOMENT_HIT_PX}px"
  style:height="{TIMELINE_MOMENT_HIT_PX}px"
  style:transform="translateX({cluster.x - TIMELINE_MOMENT_HIT_PX / 2}px)"
  data-moment-kind={cluster.kind}
  data-moment-count={cluster.count}
  data-timeline-moment={key}
  data-timeline-glide="move"
>
  <span
    class={cn(
      "size-2 rotate-45 rounded-[1.5px] bg-current ring-1 ring-background transition-transform duration-150 ease-out [@media(hover:hover)_and_(prefers-reduced-motion:no-preference)]:group-hover/moment:scale-125",
      DIAMOND_TONES[cluster.kind],
      menuShown && "ring-foreground/50",
    )}
  ></span>
</span>

{#if room >= TIMELINE_LABEL_MIN_PX}
  <span
    class="pointer-events-none absolute left-0 flex items-center gap-1 whitespace-nowrap text-[11px] font-medium leading-[14px] text-muted-foreground"
    style:top="{TIMELINE_LABEL_TOP}px"
    style:max-width="{room}px"
    style:transform="translateX({cluster.x - TIMELINE_MOMENT_LABEL_LEAD_PX}px)"
    data-timeline-moment-label={key}
    data-moment-count={cluster.count}
    data-timeline-glide="move"
  >
    <span class="min-w-0 truncate">{label}</span>
    {#if cluster.count > 1}
      <span class="shrink-0 tabular-nums">
        {m.stories_timeline_moments_more({ count: cluster.count - 1 })}
      </span>
    {/if}
  </span>
{/if}
