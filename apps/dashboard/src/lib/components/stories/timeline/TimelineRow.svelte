<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { TimelineRowHover } from "./timelineHover.svelte";
  import type { TimelineScale } from "./timelineScale";
  import type { TimelineMoment, TimelineStoryMenuRow } from "./types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps } from "@reintersect/ui";
  import { Array } from "effect";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import { useStoryProjectionIntent } from "$lib/components/stories/document/storyProjectionIntent";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useStoryOpenIntent } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import TimelineMoments from "./TimelineMoments.svelte";
  import {
    barGeometry,
    edgeCuts,
    phaseSegments,
    stickyTitleTransform,
    storyBarEnd,
    TIMELINE_BAR_HEIGHT,
    TIMELINE_BAR_TOP,
    TIMELINE_PAN_LAYER_CLASS,
    TIMELINE_ROW_HEIGHT,
    TIMELINE_TITLE_HEIGHT,
    TIMELINE_TITLE_MAX_WIDTH,
    TIMELINE_TITLE_TOP,
  } from "./timelineLayout";
  import { useTimelineMenu } from "./timelineMenuContext.svelte";
  import { edgeFadeMask, trackBackground, trackStops } from "./timelinePaint";
  import { startedOn, storyPhaseLine, storyTitle } from "./timelineText";

  interface Props {
    story: StoryPageRow;
    scale: TimelineScale;
    laneWidth: number;
    moments: ReadonlyArray<TimelineMoment> | undefined;
    now: number;
    onbar?: (hover: TimelineRowHover | null) => void;
    onopen?: (story: StoryPageRow) => void;
  }

  const { story, scale, laneWidth, moments, now, onbar, onopen }: Props = $props();

  const projectionIntent = useStoryProjectionIntent();
  const openIntent = useStoryOpenIntent();
  const menu = useTimelineMenu();

  let rowElement = $state<HTMLDivElement | null>(null);

  const interactive = useRowInteractive(() => rowElement);

  const storyId = $derived(story.id);
  const title = $derived(storyTitle(story.title));
  const menuShown = $derived(menu.isOpenFor(storyId));
  const renderWidth = $derived(scale.range()[1]);
  const endAt = $derived(
    storyBarEnd({
      phase: story.phase,
      lastActivityAt: story.lastActivityAt,
      phaseChangedAt: story.phaseChangedAt,
      now,
    }),
  );
  const segments = $derived(
    phaseSegments({
      startedAt: story.startedAt,
      endAt,
      phase: story.phase,
      changes: story.phaseChanges,
    }),
  );
  const bar = $derived(barGeometry({ segments, scale }));
  const track = $derived(trackBackground(trackStops({ segments, bar, scale })));
  const momentsX = $derived(Array.map(moments ?? [], (moment) => scale(moment.at)));
  const cuts = $derived(edgeCuts({ bar, momentsX, laneWidth }));
  const summary = $derived(
    m.stories_timeline_row_summary({
      phase: storyPhaseLine(story),
      date: startedOn(story.startedAt),
    }),
  );

  const menuRow: TimelineStoryMenuRow = {
    kind: "story",
    get storyId() {
      return story.id;
    },
    compose: null,
  };

  $effect(() => menu.register(storyId, () => menuRow));

  const hoverFrom = (element: Element, clientX: number) =>
    onbar?.({ story, clientX, row: element.getBoundingClientRect() });

  const showOnPointer = (event: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (event.pointerType === "touch") return;

    hoverFrom(event.currentTarget, event.clientX);
  };

  const showOnFocus = (event: FocusEvent & { currentTarget: HTMLAnchorElement }) => {
    if (!event.currentTarget.matches(":focus-visible")) return;

    const layer = event.currentTarget.querySelector("[data-timeline-layer]");
    const left = layer?.getBoundingClientRect().left ?? 0;

    hoverFrom(event.currentTarget, left + bar.x + bar.width / 2);
  };
</script>

<div
  bind:this={rowElement}
  role="presentation"
  class={cn(
    "group/timeline-row relative transition-colors [@media(hover:hover)]:hover:bg-muted/40",
    menuShown && "bg-muted/40",
  )}
  style:height="{TIMELINE_ROW_HEIGHT}px"
  data-timeline-row={story.id}
  onpointerenter={showOnPointer}
  onpointerleave={() => onbar?.(null)}
>
  <a
    href={storyPath(story.id)}
    draggable="false"
    class="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    data-story-id={story.id}
    {@attach interactive.ready ? projectionIntent(story.id) : undefined}
    {@attach interactive.ready ? openIntent?.attach(story.id) : undefined}
    onclick={() => onopen?.(story)}
    onfocus={showOnFocus}
    onblur={() => onbar?.(null)}
  >
    <span
      class="absolute inset-y-0 left-0 overflow-x-clip"
      style:width="{laneWidth}px"
      style:mask-image={edgeFadeMask(cuts)}
      data-timeline-lane=""
      data-timeline-fade-left={cuts.left}
      data-timeline-fade-right={cuts.right}
    >
      <span
        class={TIMELINE_PAN_LAYER_CLASS}
        style:left="{-laneWidth}px"
        style:width="{renderWidth}px"
        data-timeline-layer=""
      >
        <span
          aria-hidden="true"
          class="absolute origin-left rounded-full"
          style:left="{bar.x}px"
          style:width="{bar.width}px"
          style:top="{TIMELINE_BAR_TOP}px"
          style:height="{TIMELINE_BAR_HEIGHT}px"
          style:background-image={track}
          data-timeline-bar=""
          data-phase={story.phase}
          data-timeline-glide="stretch"
        ></span>

        <TimelineMoments {moments} {scale} {laneWidth} {bar} />
      </span>
    </span>

    <span class="sr-only">{title}</span>

    <span class="sr-only">{summary}</span>

    {#if story.whereStands}
      <span class="sr-only">{story.whereStands}</span>
    {/if}
  </a>

  <span
    class="pointer-events-none absolute left-0 overflow-x-clip"
    style:width="{laneWidth}px"
    style:top="{TIMELINE_TITLE_TOP}px"
    style:height="{TIMELINE_TITLE_HEIGHT}px"
  >
    <span
      class="absolute left-0 top-0 flex h-full w-max items-center gap-1.5 will-change-transform"
      style:max-width={TIMELINE_TITLE_MAX_WIDTH}
      style:transform={stickyTitleTransform({ bar, laneWidth })}
      data-timeline-title=""
      data-timeline-label=""
      data-timeline-glide="move"
    >
      <span
        aria-hidden="true"
        class="flex size-4 shrink-0 items-center justify-center text-[14px] leading-none"
      >
        {#if story.emoji}
          {story.emoji}
        {:else}
          <BookOpenText class="size-3.5 text-muted-foreground" />
        {/if}
      </span>

      <span
        aria-hidden="true"
        class={cn(
          "min-w-0 truncate text-[13px] font-medium leading-5",
          story.titleSource === "machine" ? MACHINE_TITLE_TONE : "text-foreground",
        )}
      >
        {title}
      </span>

      <DropdownContextMenu.Button>
        {#snippet child({ props: triggerProps })}
          <button
            {...mergeProps({ onclick: () => menu.openFrom(storyId) }, triggerProps)}
            type="button"
            aria-label={m.stories_row_actions()}
            class={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "pointer-events-auto -ml-0.5 size-6 shrink-0 rounded-full text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-4 [@media(hover:hover)]:group-hover/timeline-row:text-foreground/80 [@media(pointer:coarse)]:size-9",
              menuShown && "text-foreground",
            )}
            data-timeline-row-menu=""
          >
            <Ellipsis />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </span>
  </span>
</div>
