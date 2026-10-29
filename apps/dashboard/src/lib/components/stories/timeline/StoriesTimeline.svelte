<script module lang="ts">
  const ROW_OVERSCAN = 8;

  const SKELETON_DELAY_MS = 300;
</script>

<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { StoryListView, StoryPageRow } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { StoryStartRow } from "$lib/components/stories/storiesPage";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { TimelineRowHover } from "./timelineHover.svelte";
  import type { TimelineZoomLevel } from "./timelineScale";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import { Array } from "effect";
  import { analytics } from "$lib/analytics";
  import ViewLoadError from "$lib/components/circleChat/board/ViewLoadError.svelte";
  import { viewPillClass } from "$lib/components/circleChat/primitives/viewControls";
  import { useStoryRowActions } from "$lib/components/stories/list/storyRowActions.svelte";
  import {
    getStoriesPageQuery,
    getStoryRowQuery,
    STORIES_PAGE_SIZE,
    toStoryStartRow,
  } from "$lib/components/stories/storiesPage";
  import { provideStoryOpenPrefetch } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import TimelineComposeRow from "$lib/components/stories/thread/TimelineComposeRow.svelte";
  import { ZeroVirtualList } from "$lib/components/zero";
  import TimelineAxis from "./TimelineAxis.svelte";
  import TimelineBarCard from "./TimelineBarCard.svelte";
  import TimelineGridLines from "./TimelineGridLines.svelte";
  import TimelineMenu from "./TimelineMenu.svelte";
  import TimelineMomentsReader from "./TimelineMomentsReader.svelte";
  import TimelineRow from "./TimelineRow.svelte";
  import TimelineSkeleton from "./TimelineSkeleton.svelte";
  import TimelineTodayLine from "./TimelineTodayLine.svelte";
  import TimelineZoom from "./TimelineZoom.svelte";
  import { TimelineGestures } from "./timelineGestures.svelte";
  import { TimelineBarHover } from "./timelineHover.svelte";
  import {
    placeCard,
    TIMELINE_AXIS_HEIGHT,
    TIMELINE_GUTTER_CLASS,
    TIMELINE_GUTTER_PADDING_CLASS,
    TIMELINE_ROW_HEIGHT,
  } from "./timelineLayout";
  import { TimelineMomentReads } from "./timelineMomentReads.svelte";
  import { DEFAULT_TIMELINE_ZOOM, TIMELINE_DAY_MS, ZOOM_SPAN_DAYS } from "./timelineScale";
  import { TimelineViewport } from "./timelineViewport.svelte";
  import { glideTimelineZoom } from "./timelineZoomGlide";

  interface Props {
    view: StoryListView;
    q?: string;
    phase?: StoryPhase;
    now?: number;
    initialSpanDays?: number;
    pending?: boolean;
    emptyState?: Snippet;
    errorState?: Snippet<[retry: () => void]>;
    class?: string;
  }

  const {
    view,
    q,
    phase,
    now,
    initialSpanDays = ZOOM_SPAN_DAYS[DEFAULT_TIMELINE_ZOOM],
    pending = false,
    emptyState,
    errorState,
    class: className,
  }: Props = $props();

  provideStoryOpenPrefetch();

  let root = $state<HTMLDivElement | null>(null);
  let surface = $state<HTMLElement | null>(null);
  let scroller = $state<HTMLDivElement | null>(null);
  let laneWidth = $state(0);
  let chartHeight = $state(0);
  let retryEpoch = $state(0);
  let controller = $state.raw<ZeroVirtualListController<StoryPageRow, StoryStartRow>>();

  const hasRows = $derived((controller?.loadedRows.length ?? 0) > 0);
  const loading = $derived(
    pending ||
      controller === undefined ||
      (!(hasRows || controller.complete) && controller.error === undefined),
  );
  const listContextParams = $derived({ view, q, phase, retryEpoch });

  const viewport = new TimelineViewport({
    now: () => now,
    width: () => laneWidth,
    laneLeft: () => scroller?.getBoundingClientRect().left ?? 0,
    initialSpan: () => initialSpanDays * TIMELINE_DAY_MS,
    surface: () => surface,
    glide: (apply) => glideTimelineZoom(surface, apply),
    onGestureZoom: () => hover.dismiss(),
  });
  const gestures = new TimelineGestures(viewport);
  const hover = new TimelineBarHover();
  const moments = new TimelineMomentReads({
    storyIds: () => Array.map(controller?.loadedRows ?? [], ({ id }) => id),
  });
  const actions = useStoryRowActions({ remove: (storyId) => controller?.remove([storyId]) });

  const pendingScroll = { moved: false };

  const renderWidth = $derived(viewport.scale.range()[1]);
  const card = $derived.by(() => {
    const { target } = hover;

    if (target === null || root === null) return null;

    return {
      story: target.story,
      ...placeCard({ anchor: target.anchor, width: root.clientWidth, height: root.clientHeight }),
    };
  });

  const retry = () => {
    retryEpoch += 1;
  };

  const zoomTo = (zoom: TimelineZoomLevel) => {
    hover.dismiss();
    viewport.setZoom(zoom);
  };

  const goToToday = () => {
    hover.dismiss();
    viewport.goToToday();
  };

  const onbar = (row: TimelineRowHover | null) =>
    hover.followRow({ row, root, blocked: gestures.dragging });

  const openStory = (story: StoryPageRow) =>
    analytics.capture("story_opened", { story_id: story.id, from: "timeline" });

  const onscroll = () => {
    hover.dismiss();

    if (pending) pendingScroll.moved = true;
  };

  $effect(() => {
    if (pending || !pendingScroll.moved || scroller === null) return;

    pendingScroll.moved = false;
    scroller.scrollTop = 0;
  });

  const onwheel = (event: WheelEvent) => {
    hover.dismiss();
    viewport.wheel(event);
  };

  const onkeydown = (event: KeyboardEvent) => {
    hover.dismiss();
    viewport.keydown(event);
  };

  const onpointermove = (event: PointerEvent) => {
    gestures.pointermove(event);

    if (gestures.dragging) hover.dismiss();
  };

  const oncontextmenucapture = (event: MouseEvent) => {
    hover.dismiss();
    gestures.contextmenucapture(event);
  };
</script>

{#snippet gridLayer()}
  <TimelineGridLines lines={viewport.gridLines} {laneWidth} height={chartHeight} {renderWidth} />
{/snippet}

{#snippet todayLayer()}
  <TimelineTodayLine x={viewport.todayX} {laneWidth} height={chartHeight} {renderWidth} />
{/snippet}

{#snippet skeleton()}
  <TimelineSkeleton scale={viewport.scale} {laneWidth} now={viewport.now} />
{/snippet}

{#each moments.blocks as block (block.key)}
  <TimelineMomentsReader reads={moments} {block} range={viewport.momentsRange} />
{/each}

<div
  bind:this={root}
  class={cn(
    "relative flex h-full min-h-0 flex-col",
    TIMELINE_GUTTER_CLASS,
    pending && "timeline-pending-reveal",
    className,
  )}
  style:--timeline-reveal-delay="{SKELETON_DELAY_MS}ms"
  data-stories-timeline=""
>
  <div
    class={cn("flex h-10 shrink-0 items-center justify-end gap-2", TIMELINE_GUTTER_PADDING_CLASS)}
  >
    <button type="button" class={viewPillClass(false)} onclick={goToToday}>
      {m.stories_timeline_today()}
    </button>
    <TimelineZoom zoom={viewport.preset} onzoom={zoomTo} />
  </div>

  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <section
    bind:this={surface}
    aria-label={m.stories_timeline_label()}
    class={cn(
      "relative flex min-h-0 flex-1 touch-pan-y select-none flex-col",
      gestures.dragging && "cursor-grabbing",
    )}
    data-timeline-surface=""
    {onwheel}
    {onkeydown}
    onpointerdown={gestures.pointerdown}
    {onpointermove}
    onpointerup={gestures.pointerup}
    onpointercancel={gestures.pointercancel}
    onclickcapture={gestures.clickcapture}
    {oncontextmenucapture}
  >
    <div
      class="relative shrink-0 border-b border-border/70"
      style:height="{TIMELINE_AXIS_HEIGHT}px"
    >
      <div class="absolute inset-y-0 left-0">
        <TimelineAxis axis={viewport.axis} width={laneWidth} />
      </div>
    </div>

    <div
      bind:this={scroller}
      bind:clientWidth={laneWidth}
      bind:clientHeight={chartHeight}
      class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
      data-timeline-scroller=""
      {onscroll}
    >
      {#if hasRows}
        {@render gridLayer()}
      {:else if loading}
        <DelayedShow delayMs={SKELETON_DELAY_MS}>{@render gridLayer()}</DelayedShow>
      {/if}

      {#if pending}
        <div class="sticky top-0 h-0">
          <div class="absolute inset-x-0 top-0">
            {@render skeleton()}
          </div>
        </div>
      {/if}

      <div class={cn(pending && "invisible")}>
        <TimelineMenu
          filter={view}
          blocked={() => gestures.dragging}
          ondismiss={actions.dismiss}
          onrestore={actions.restore}
          onretry={actions.retry}
        >
          {#snippet children(menuProps)}
            <div {...menuProps}>
              <ZeroVirtualList
                bind:controller
                getScrollElement={() => scroller}
                {listContextParams}
                historyKey={`stories-timeline-${view}-${phase ?? ""}`}
                getSingleQuery={({ id }) => ({
                  query: getStoryRowQuery({ view, q, phase, id }),
                  options: { ttl: "1m" },
                })}
                getPageQuery={({ limit, start, dir }) => ({
                  query: getStoriesPageQuery({ view, q, phase, dir, limit, start }),
                  options: { ttl: "1m" },
                })}
                toStartRow={toStoryStartRow}
                getRowKey={({ id }) => id}
                pageSize={STORIES_PAGE_SIZE}
                itemSize={TIMELINE_ROW_HEIGHT}
                overscan={ROW_OVERSCAN}
              >
                {#snippet children(story)}
                  {#if story.composeState === null}
                    <TimelineRow
                      {story}
                      scale={viewport.scale}
                      laneWidth={viewport.inset}
                      moments={moments.momentsFor(story.id)}
                      now={viewport.now}
                      {onbar}
                      onopen={openStory}
                    />
                  {:else}
                    <TimelineComposeRow
                      {story}
                      compose={story.composeState}
                      scale={viewport.scale}
                      laneWidth={viewport.inset}
                      now={viewport.now}
                      onopen={openStory}
                      onretry={actions.retry}
                      ondismiss={actions.dismiss}
                    />
                  {/if}
                {/snippet}

                {#snippet listSkeleton()}
                  {@render skeleton()}
                {/snippet}

                {#snippet edgeIndicator()}
                  <LoaderCircle class="size-5 animate-spin text-muted-foreground" />
                {/snippet}

                {#snippet empty()}
                  {#if emptyState}
                    {@render emptyState()}
                  {:else}
                    <div class="flex flex-col items-center gap-1 px-6 py-16 text-center">
                      <p class="text-sm font-medium text-foreground">
                        {q === undefined
                          ? m.stories_timeline_empty_title()
                          : m.stories_timeline_empty_search()}
                      </p>
                      {#if q === undefined}
                        <p class="max-w-sm text-pretty text-[13px] leading-5 text-muted-foreground">
                          {m.stories_timeline_empty_body()}
                        </p>
                      {/if}
                    </div>
                  {/if}
                {/snippet}

                {#snippet error()}
                  {#if errorState}
                    {@render errorState(retry)}
                  {:else}
                    <ViewLoadError message={m.stories_timeline_load_failed()} onretry={retry} />
                  {/if}
                {/snippet}
              </ZeroVirtualList>
            </div>
          {/snippet}
        </TimelineMenu>
      </div>

      <div aria-hidden="true" class="h-4"></div>
    </div>

    {#if hasRows}
      {@render todayLayer()}
    {:else if loading}
      <DelayedShow delayMs={SKELETON_DELAY_MS}>{@render todayLayer()}</DelayedShow>
    {/if}
  </section>

  {#if card}
    <div
      class="pointer-events-none absolute z-40"
      style:left="{card.left}px"
      style:top="{card.top}px"
      style:transform={card.above ? "translateY(-100%)" : undefined}
    >
      <TimelineBarCard story={card.story} open={hover.open} />
    </div>
  {/if}
</div>

<style>
  .timeline-pending-reveal {
    animation: timeline-pending-reveal 0s var(--timeline-reveal-delay) forwards;
  }

  @keyframes timeline-pending-reveal {
    to {
      visibility: visible;
    }
  }
</style>
