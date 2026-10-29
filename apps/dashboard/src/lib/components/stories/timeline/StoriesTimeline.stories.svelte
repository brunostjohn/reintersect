<script module lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { TimelineZoomLevel } from "./timelineScale";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import StoriesTimeline from "./StoriesTimeline.svelte";
  import { manyTimelineStories, TIMELINE_STORIES, TIMELINE_STORY_NOW } from "./storiesFixtures";
  import TimelineHarness from "./TimelineHarness.svelte";
  import TimelineLoadCue from "./TimelineLoadCue.svelte";
  import { TIMELINE_ROW_HEIGHT } from "./timelineLayout";
  import { DEFAULT_TIMELINE_ZOOM, ZOOM_SPAN_DAYS } from "./timelineScale";
  import { TIMELINE_PAN_VAR } from "./timelineViewport.svelte";

  interface TimelineStoryArgs {
    readonly theme?: StoryTheme;
    readonly zoom?: TimelineZoomLevel;
    readonly spanDays?: number;
    readonly stories?: ReadonlyArray<StoryPageRow>;
    readonly pageState?: ViewStoryState;
    readonly momentsState?: ViewStoryState;
    readonly q?: string;
    readonly frame?: "wide" | "narrow" | "phone";
    readonly pending?: boolean;
    readonly loadsOnCue?: boolean;
  }

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const MANY = 300;

  const FIVE_HUNDRED = 500;

  const FAST_SCROLL_STEPS = 30;

  const MOUNTED_ROWS_CEILING = 120;

  const CUSTOM_SPAN_DAYS = 55;

  const PINCH_DELTA_PX = -30;

  const PAN_DELTA_PX = 40;

  const PINCH_GROWTH = 1.2;

  const EDGE_TO_EDGE = "w-auto max-w-none -mx-6 max-md:mx-0";

  const OPENING_MONTH = new Date(2026, 9, 1).getTime();

  const FRAME_CLASSES = {
    wide: "h-[560px] w-full",
    narrow: "h-[560px] w-[720px] max-w-full",
    phone: "h-[640px] w-[375px] max-w-full",
  } as const;

  const QUIET_STORIES = Array.filter(
    TIMELINE_STORIES,
    (story) => story.phase === "quiet" || story.phase === "done",
  );

  const DECIDING_STORIES = Array.filter(TIMELINE_STORIES, (story) =>
    ["story-mobile", "story-billing", "story-launch", "story-pricing"].includes(story.id),
  );

  const found = (canvasElement: HTMLElement, selector: string) =>
    waitFor(() => {
      const element = canvasElement.querySelector<HTMLElement>(selector);

      if (!element) throw new Error(`Missing ${selector}`);

      return element;
    });

  const showsTheTodayLine = async ({ canvasElement }: PlayContext) => {
    await found(canvasElement, "[data-timeline-today]");
  };

  const clustersTheMoments = async ({ canvasElement }: PlayContext) => {
    await found(canvasElement, '[data-moment-kind="decision"][data-moment-count="4"]');

    const label = await found(
      canvasElement,
      '[data-timeline-row="story-mobile"] [data-timeline-moment-label][data-moment-count="4"]',
    );

    await expect(label).toHaveTextContent("Weekly TestFlight builds");
    await expect(label).toHaveTextContent("+3");
  };

  const warmsTowardADecision = async ({ canvasElement }: PlayContext) => {
    const warmth = await found(
      canvasElement,
      '[data-timeline-row="story-billing"] [data-timeline-warmth]',
    );

    await expect(warmth.style.backgroundImage).toContain("linear-gradient");
  };

  const fadesAQuietStory = async ({ canvasElement }: PlayContext) => {
    const bar = await found(
      canvasElement,
      '[data-timeline-row="story-onboarding"] [data-timeline-bar]',
    );

    await expect(bar.style.backgroundImage).toContain("/ 0) 100%");
  };

  const runsGridlinesWithTheTodayLine = async ({ canvasElement }: PlayContext) => {
    const today = await found(canvasElement, "[data-timeline-today]");
    const grid = await found(canvasElement, "[data-timeline-grid]");

    await expect(grid.getBoundingClientRect().bottom).toBeCloseTo(
      today.getBoundingClientRect().bottom,
      0,
    );
  };

  const opensTheBarCard = async ({ canvasElement }: PlayContext) => {
    const row = await found(canvasElement, '[data-timeline-row="story-mobile"]');

    await userEvent.hover(row);

    const card = await found(canvasElement, '[data-timeline-card="story-mobile"]');

    await waitFor(() => expect(card.className).toContain("opacity-100"), { timeout: 2000 });
  };

  const rightClick = async (element: HTMLElement) => {
    const { left, top } = element.getBoundingClientRect();

    await fireEvent.contextMenu(element, { clientX: left + 4, clientY: top + 4 });
  };

  const menuItem = (canvasElement: HTMLElement, name: string) =>
    within(canvasElement.ownerDocument.body).findByRole("menuitem", { name });

  const opensTheRowMenu = async ({ canvasElement }: PlayContext) => {
    await rightClick(
      await found(canvasElement, '[data-timeline-row="story-mobile"] [data-timeline-title]'),
    );

    await expect(await menuItem(canvasElement, m.stories_row_dismiss())).toBeVisible();
    await expect(await menuItem(canvasElement, m.common_actions_copy_link())).toBeVisible();
  };

  const opensTheRowMenuFromTheBar = async ({ canvasElement }: PlayContext) => {
    await rightClick(
      await found(canvasElement, '[data-timeline-row="story-pricing"] [data-timeline-bar]'),
    );

    await expect(await menuItem(canvasElement, m.stories_row_dismiss())).toBeVisible();
  };

  const opensTheRowActionsButton = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(
      await found(canvasElement, '[data-timeline-row="story-mobile"] [data-timeline-row-menu]'),
    );

    await expect(await menuItem(canvasElement, m.common_actions_open())).toBeVisible();
  };

  const opensTheMomentMenu = async ({ canvasElement }: PlayContext) => {
    await rightClick(
      await found(
        canvasElement,
        '[data-timeline-row="story-mobile"] [data-moment-kind="decision"][data-moment-count="4"]',
      ),
    );

    const open = await menuItem(
      canvasElement,
      m.stories_timeline_moment_open({ kind: "decision" }),
    );

    await waitFor(() => expect(open.hasAttribute("data-disabled")).toBe(false));
    await expect(await menuItem(canvasElement, m.common_actions_copy_link())).toBeVisible();
  };

  const pansWithoutRedrawingRows = async ({ canvasElement }: PlayContext) => {
    const scroller = await found(canvasElement, "[data-timeline-scroller]");
    const surface = await found(canvasElement, "[data-timeline-surface]");
    const bar = await found(
      canvasElement,
      '[data-timeline-row="story-mobile"] [data-timeline-bar]',
    );
    const before = bar.style.left;

    scroller.dispatchEvent(
      new WheelEvent("wheel", { deltaX: 40, deltaY: 0, bubbles: true, cancelable: true }),
    );

    await waitFor(() =>
      expect(Number.parseFloat(surface.style.getPropertyValue(TIMELINE_PAN_VAR))).toBeCloseTo(-40),
    );
    await expect(bar.style.left).toBe(before);
  };

  const keepsTheTitleOnScreen = async ({ canvasElement }: PlayContext) => {
    const lane = await found(
      canvasElement,
      '[data-timeline-row="story-roadmap"] [data-timeline-lane]',
    );
    const title = await found(
      canvasElement,
      '[data-timeline-row="story-roadmap"] [data-timeline-title]',
    );
    const month = await found(canvasElement, `[data-timeline-period="${OPENING_MONTH}"]`);

    await expect(title.getBoundingClientRect().left).toBeGreaterThan(
      lane.getBoundingClientRect().left,
    );
    await expect(title.getBoundingClientRect().left).toBeCloseTo(
      month.getBoundingClientRect().left,
      0,
    );
  };

  const zoomsToAQuarter = async ({ canvasElement }: PlayContext) => {
    const quarter = await found(canvasElement, '[data-zoom="quarter"]');

    await userEvent.click(quarter);
    await waitFor(() => expect(quarter.getAttribute("aria-pressed")).toBe("true"));
  };

  const pressedPresets = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll('[data-zoom][aria-pressed="true"]').length;

  const highlightsNoPreset = async ({ canvasElement }: PlayContext) => {
    await found(canvasElement, "[data-timeline-zoom]");
    await expect(pressedPresets(canvasElement)).toBe(0);
  };

  const pinch = (scroller: HTMLElement) => {
    const { left, width } = scroller.getBoundingClientRect();

    scroller.dispatchEvent(
      new WheelEvent("wheel", {
        ctrlKey: true,
        deltaY: PINCH_DELTA_PX,
        clientX: left + width / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  };

  const panAmount = (surface: HTMLElement) =>
    Number.parseFloat(surface.style.getPropertyValue(TIMELINE_PAN_VAR));

  const pinchesToACustomZoom = async ({ canvasElement }: PlayContext) => {
    const scroller = await found(canvasElement, "[data-timeline-scroller]");
    const month = await found(canvasElement, '[data-zoom="month"]');

    await expect(month.getAttribute("aria-pressed")).toBe("true");

    pinch(scroller);

    await waitFor(() => expect(month.getAttribute("aria-pressed")).toBe("false"));
    await expect(pressedPresets(canvasElement)).toBe(0);
  };

  const skeletonBar = (canvasElement: HTMLElement) =>
    found(canvasElement, '[data-timeline-skeleton-row="2"] [data-timeline-skeleton-bar]');

  const panTheSkeleton = async ({ canvasElement }: PlayContext) => {
    const bar = await skeletonBar(canvasElement);
    const scroller = await found(canvasElement, "[data-timeline-scroller]");
    const surface = await found(canvasElement, "[data-timeline-surface]");
    const before = bar.getBoundingClientRect().left;

    scroller.dispatchEvent(
      new WheelEvent("wheel", {
        deltaX: PAN_DELTA_PX,
        deltaY: 0,
        bubbles: true,
        cancelable: true,
      }),
    );

    await waitFor(() => expect(panAmount(surface)).toBeCloseTo(-PAN_DELTA_PX));
    await expect(bar.getBoundingClientRect().left).toBeCloseTo(before - PAN_DELTA_PX, 0);
  };

  const pinchTheSkeleton = async ({ canvasElement }: PlayContext) => {
    const bar = await skeletonBar(canvasElement);
    const scroller = await found(canvasElement, "[data-timeline-scroller]");
    const before = bar.getBoundingClientRect().width;

    pinch(scroller);

    await waitFor(() =>
      expect(bar.getBoundingClientRect().width).toBeGreaterThan(before * PINCH_GROWTH),
    );
    await expect(pressedPresets(canvasElement)).toBe(0);
  };

  const keepsTheZoomWhenRowsArrive = async ({ canvasElement }: PlayContext) => {
    const scroller = await found(canvasElement, "[data-timeline-scroller]");
    const month = await found(canvasElement, '[data-zoom="month"]');

    await found(canvasElement, "[data-timeline-skeleton]");
    pinch(scroller);
    await waitFor(() => expect(month.getAttribute("aria-pressed")).toBe("false"));

    const tick = await found(canvasElement, "[data-timeline-tick]");
    const before = tick.getBoundingClientRect().left;

    await fireEvent.click(await found(canvasElement, "[data-timeline-load-cue]"));
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-timeline-row="story-mobile"]')).toBeVisible(),
    );
    await expect(canvasElement.querySelector("[data-timeline-skeleton]")).toBeNull();
    await expect(tick.getBoundingClientRect().left).toBeCloseTo(before, 0);
    await expect(pressedPresets(canvasElement)).toBe(0);
  };

  const pagesOnScroll = async ({ canvasElement }: PlayContext) => {
    const scroller = await found(canvasElement, "[data-timeline-scroller]");

    await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight));

    const firstPage = scroller.scrollHeight;

    scroller.scrollTop = scroller.scrollHeight;

    await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(firstPage), {
      timeout: 5000,
    });
  };

  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const mountedRows = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-id]").length;

  const scrollsFast = async ({ canvasElement }: PlayContext) => {
    const scroller = await found(canvasElement, "[data-timeline-scroller]");

    await waitFor(() => expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight));

    for (const step of Array.makeBy(FAST_SCROLL_STEPS, (index) => index + 1)) {
      scroller.scrollTop = step * scroller.clientHeight * 2;
      await nextFrame();
      await expect(mountedRows(canvasElement)).toBeLessThan(MOUNTED_ROWS_CEILING);
    }

    await waitFor(
      () => {
        scroller.scrollTop = scroller.scrollHeight;

        expect(scroller.scrollTop + scroller.clientHeight).toBeGreaterThanOrEqual(
          scroller.scrollHeight - 1,
        );
        expect(scroller.scrollHeight).toBeGreaterThanOrEqual(FIVE_HUNDRED * TIMELINE_ROW_HEIGHT);
      },
      { timeout: 20_000 },
    );
    await expect(mountedRows(canvasElement)).toBeLessThan(MOUNTED_ROWS_CEILING);
  };

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Timeline",
    render: template,
    parameters: { layout: "fullscreen" },
    args: { theme: "dark", zoom: "month" },
  });
</script>

{#snippet timeline(args: TimelineStoryArgs, pending: boolean)}
  <StoriesTimeline
    view="live"
    q={args.q}
    now={TIMELINE_STORY_NOW}
    initialSpanDays={args.spanDays ?? ZOOM_SPAN_DAYS[args.zoom ?? DEFAULT_TIMELINE_ZOOM]}
    {pending}
  />
{/snippet}

{#snippet template(args: TimelineStoryArgs)}
  <TimelineHarness
    theme={args.theme}
    stories={args.stories}
    pageState={args.pageState}
    momentsState={args.momentsState}
    class={EDGE_TO_EDGE}
  >
    <div class={FRAME_CLASSES[args.frame ?? "wide"]} data-timeline-story="">
      {#if args.loadsOnCue}
        <TimelineLoadCue>
          {#snippet children(pending)}
            {@render timeline(args, pending)}
          {/snippet}
        </TimelineLoadCue>
      {:else}
        {@render timeline(args, args.pending ?? false)}
      {/if}
    </div>
  </TimelineHarness>
{/snippet}

<Story name="Month, dark" exportName="MonthDark" />

<Story name="Month, light" exportName="MonthLight" args={{ theme: "light" }} />

<Story name="Two weeks" exportName="TwoWeeks" args={{ zoom: "twoWeeks" }} />

<Story name="Quarter" exportName="Quarter" args={{ zoom: "quarter" }} />

<Story name="Year" exportName="Year" args={{ zoom: "year" }} />

<Story name="Year, light" exportName="YearLight" args={{ zoom: "year", theme: "light" }} />

<Story
  name="Today line"
  exportName="TodayLine"
  args={{ zoom: "twoWeeks" }}
  play={showsTheTodayLine}
/>

<Story name="Moments clustered" exportName="MomentsClustered" play={clustersTheMoments} />

<Story
  name="Decisions, calls and Agreed"
  exportName="DecisionsCallsAgreed"
  args={{ stories: DECIDING_STORIES, zoom: "twoWeeks" }}
  play={warmsTowardADecision}
/>

<Story
  name="Decisions, calls and Agreed, light"
  exportName="DecisionsCallsAgreedLight"
  args={{ stories: DECIDING_STORIES, theme: "light" }}
/>

<Story
  name="Quiet and done stories"
  exportName="QuietStories"
  args={{ stories: QUIET_STORIES }}
  play={fadesAQuietStory}
/>

<Story
  name="Gridlines run as far as today"
  exportName="GridToToday"
  args={{ stories: DECIDING_STORIES }}
  play={runsGridlinesWithTheTodayLine}
/>

<Story
  name="Title sticks when the bar starts offscreen"
  exportName="StickyTitle"
  args={{ zoom: "twoWeeks" }}
  play={keepsTheTitleOnScreen}
/>

<Story
  name="Moments still loading"
  exportName="MomentsLoading"
  args={{ momentsState: "loading" }}
/>

<Story name="Moments failed" exportName="MomentsFailed" args={{ momentsState: "error" }} />

<Story name="No moments in view" exportName="MomentsEmpty" args={{ momentsState: "empty" }} />

<Story name="Right-click a row" exportName="RowContextMenu" play={opensTheRowMenu} />

<Story name="Right-click a bar" exportName="BarContextMenu" play={opensTheRowMenuFromTheBar} />

<Story name="Story actions button" exportName="RowActions" play={opensTheRowActionsButton} />

<Story name="Right-click a moment" exportName="MomentContextMenu" play={opensTheMomentMenu} />

<Story
  name="Trackpad pan moves one layer"
  exportName="TrackpadPan"
  play={pansWithoutRedrawingRows}
/>

<Story name="Hover card" exportName="HoverCard" play={opensTheBarCard} />

<Story name="Zoom with the control" exportName="ZoomControl" play={zoomsToAQuarter} />

<Story
  name="Custom zoom, between Month and Quarter"
  exportName="CustomZoom"
  args={{ spanDays: CUSTOM_SPAN_DAYS }}
  play={highlightsNoPreset}
/>

<Story
  name="Custom zoom, light"
  exportName="CustomZoomLight"
  args={{ spanDays: CUSTOM_SPAN_DAYS, theme: "light" }}
/>

<Story name="Trackpad pinch zooms freely" exportName="PinchZoom" play={pinchesToACustomZoom} />

<Story name="Narrow container" exportName="Narrow" args={{ frame: "narrow" }} />

<Story name="Phone, timeline chosen" exportName="Phone" args={{ frame: "phone" }} />

<Story
  name="Phone, timeline chosen, light"
  exportName="PhoneLight"
  args={{ frame: "phone", theme: "light" }}
/>

<Story
  name="300 stories, pages as you scroll"
  exportName="ManyStories"
  args={{ stories: manyTimelineStories(MANY) }}
  play={pagesOnScroll}
/>

<Story
  name="500 stories, scrolled fast"
  exportName="FiveHundredScrolledFast"
  args={{ stories: manyTimelineStories(FIVE_HUNDRED) }}
  play={scrollsFast}
/>

<Story name="Empty" exportName="Empty" args={{ pageState: "empty" }} />

<Story name="Search with no matches" exportName="SearchNoMatches" args={{ q: "zebra" }} />

<Story name="Loading" exportName="Loading" args={{ pageState: "loading" }} />

<Story
  name="Loading, light"
  exportName="LoadingLight"
  args={{ pageState: "loading", theme: "light" }}
/>

<Story
  name="Skeleton pans with the trackpad"
  exportName="SkeletonPan"
  args={{ pageState: "loading" }}
  play={panTheSkeleton}
/>

<Story
  name="Skeleton stretches with a pinch"
  exportName="SkeletonPinch"
  args={{ pageState: "loading" }}
  play={pinchTheSkeleton}
/>

<Story name="Skeleton while the summary loads" exportName="Pending" args={{ pending: true }} />

<Story
  name="Loading, then loaded, keeps the zoom"
  exportName="LoadingKeepsZoom"
  args={{ loadsOnCue: true }}
  play={keepsTheZoomWhenRowsArrive}
/>

<Story name="Error" exportName="LoadError" args={{ pageState: "error" }} />
