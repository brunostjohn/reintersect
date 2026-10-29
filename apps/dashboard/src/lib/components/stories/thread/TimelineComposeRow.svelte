<script module lang="ts">
  const TRACK_PX = 72;

  const STALLED_LINE_TOP = 28;

  const STALLED_LINE_HEIGHT = 24;
</script>

<script lang="ts">
  import type { StoryComposeState } from "@reintersect/effect/schema";
  import type { StoryPageRow } from "@reintersect/zero";
  import type { TimelineScale } from "$lib/components/stories/timeline/timelineScale";
  import type { TimelineStoryMenuRow } from "$lib/components/stories/timeline/types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps } from "@reintersect/ui";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useStoryOpenIntent } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import {
    stickyTitleTransform,
    TIMELINE_BAR_HEIGHT,
    TIMELINE_BAR_TOP,
    TIMELINE_PAN_LAYER_CLASS,
    TIMELINE_ROW_HEIGHT,
    TIMELINE_TITLE_HEIGHT,
    TIMELINE_TITLE_MAX_WIDTH,
    TIMELINE_TITLE_TOP,
  } from "$lib/components/stories/timeline/timelineLayout";
  import { useTimelineMenu } from "$lib/components/stories/timeline/timelineMenuContext.svelte";
  import { storyTitle } from "$lib/components/stories/timeline/timelineText";
  import { useRowInteractive } from "$lib/hooks";
  import StoryComposeActions from "./StoryComposeActions.svelte";
  import { storyComposeLine, storyComposeStalled } from "./storyCompose";

  interface Props {
    story: StoryPageRow;
    compose: StoryComposeState;
    scale: TimelineScale;
    laneWidth: number;
    now: number;
    onopen?: (story: StoryPageRow) => void;
    onretry: (storyId: string) => void;
    ondismiss: (storyId: string) => void;
  }

  const { story, compose, scale, laneWidth, now, onopen, onretry, ondismiss }: Props = $props();

  const openIntent = useStoryOpenIntent();
  const menu = useTimelineMenu();

  let rowElement = $state<HTMLDivElement | null>(null);

  const interactive = useRowInteractive(() => rowElement);

  const storyId = $derived(story.id);
  const title = $derived(storyTitle(story.title));
  const line = $derived(storyComposeLine(compose));
  const stalled = $derived(storyComposeStalled(compose));
  const menuShown = $derived(menu.isOpenFor(storyId));
  const renderWidth = $derived(scale.range()[1]);
  const track = $derived({ x: scale(now) - TRACK_PX, width: TRACK_PX });
  const sticky = $derived(stickyTitleTransform({ bar: track, laneWidth }));

  const menuRow: TimelineStoryMenuRow = {
    kind: "story",
    get storyId() {
      return story.id;
    },
    get compose() {
      return compose;
    },
  };

  $effect(() => menu.register(storyId, () => menuRow));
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
  data-story-compose={compose}
>
  <a
    href={storyPath(story.id)}
    draggable="false"
    class="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    data-story-id={story.id}
    {@attach interactive.ready ? openIntent?.attach(story.id) : undefined}
    onclick={() => onopen?.(story)}
  >
    {#if !stalled}
      <span class="absolute inset-y-0 left-0 overflow-x-clip" style:width="{laneWidth}px">
        <span
          class={TIMELINE_PAN_LAYER_CLASS}
          style:left="{-laneWidth}px"
          style:width="{renderWidth}px"
        >
          <span
            aria-hidden="true"
            class="absolute overflow-hidden rounded-full bg-muted"
            style:left="{track.x}px"
            style:width="{track.width}px"
            style:top="{TIMELINE_BAR_TOP}px"
            style:height="{TIMELINE_BAR_HEIGHT}px"
            data-story-compose-track=""
            data-timeline-glide="move"
          >
            <span
              class="compose-sweep absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-foreground/15 to-transparent"
            ></span>
          </span>
        </span>
      </span>
    {/if}

    <span class="sr-only">{title}</span>

    <span class="sr-only">{line}</span>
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
      style:transform={sticky}
      data-timeline-title=""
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

      {#if !stalled}
        <LoaderCircle
          class="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
          aria-hidden="true"
          data-story-compose-spinner=""
        />
      {/if}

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

  {#if stalled}
    <span
      class="pointer-events-none absolute left-0 overflow-x-clip"
      style:width="{laneWidth}px"
      style:top="{STALLED_LINE_TOP}px"
      style:height="{STALLED_LINE_HEIGHT}px"
    >
      <span
        class="absolute left-0 top-0 flex h-full w-max items-center gap-2 will-change-transform"
        style:max-width={TIMELINE_TITLE_MAX_WIDTH}
        style:transform={sticky}
        data-timeline-glide="move"
      >
        <span
          aria-hidden="true"
          class="min-w-0 truncate text-[13px] leading-5 text-muted-foreground"
          data-story-compose-line={compose}
        >
          {line}
        </span>
        <StoryComposeActions {storyId} {onretry} {ondismiss} />
      </span>
    </span>
  {/if}
</div>

<style>
  .compose-sweep {
    animation: compose-sweep 1.4s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    will-change: transform;
  }

  @keyframes compose-sweep {
    from {
      transform: translate3d(-100%, 0, 0);
    }

    to {
      transform: translate3d(200%, 0, 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .compose-sweep {
      animation: none;
      opacity: 0;
    }
  }
</style>
