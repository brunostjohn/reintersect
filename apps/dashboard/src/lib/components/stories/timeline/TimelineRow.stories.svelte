<script module lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { ViewStoryState } from "$lib/components/circleChat/board/viewStoryState";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { TimelineMomentsRange } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor } from "storybook/test";
  import { TIMELINE_STORY_NOW, timelineRowMoments, timelineStoryById } from "./storiesFixtures";
  import TimelineHarness from "./TimelineHarness.svelte";
  import TimelineMenu from "./TimelineMenu.svelte";
  import TimelineRow from "./TimelineRow.svelte";
  import { TIMELINE_GUTTER_CLASS } from "./timelineLayout";
  import {
    createTimelineScale,
    domainAt,
    momentsWindow,
    renderWindow,
    TIMELINE_DAY_MS,
    TIMELINE_RENDER_SPANS,
    TODAY_RATIO,
    ZOOM_SPAN_DAYS,
  } from "./timelineScale";

  interface RowStoryArgs {
    readonly storyIds?: ReadonlyArray<string>;
    readonly theme?: StoryTheme;
    readonly momentsState?: ViewStoryState;
    readonly spanDays?: number;
    readonly atDaysAgo?: number;
  }

  interface RowMomentsOptions {
    readonly story: StoryPageRow;
    readonly range: TimelineMomentsRange;
    readonly state?: ViewStoryState;
  }

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LANE_WIDTH = 880;

  const CUSTOM_SPAN_DAYS = 55;

  const PAST_SPAN_DAYS = 14;

  const PAST_AT_DAYS_AGO = 30;

  const rowView = ({ spanDays = ZOOM_SPAN_DAYS.month, atDaysAgo = 0 }: RowStoryArgs) => {
    const domain = domainAt({
      span: spanDays * TIMELINE_DAY_MS,
      at: TIMELINE_STORY_NOW - atDaysAgo * TIMELINE_DAY_MS,
      ratio: TODAY_RATIO,
    });

    return {
      scale: createTimelineScale({
        domain: renderWindow(domain),
        width: LANE_WIDTH * TIMELINE_RENDER_SPANS,
      }),
      range: momentsWindow(domain),
    };
  };

  const momentsOf = ({ story, range, state = "populated" }: RowMomentsOptions) => {
    if (state === "loading" || state === "error") return undefined;
    if (state === "empty") return [];

    return timelineRowMoments(story, range);
  };

  const found = (canvasElement: HTMLElement, selector: string) =>
    waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector<HTMLElement>(selector);

      if (!element) throw new Error(`Missing ${selector}`);

      return element;
    });

  const fadesOf = async (canvasElement: HTMLElement, storyId: string) => {
    const lane = await found(
      canvasElement,
      `[data-timeline-row="${storyId}"] [data-timeline-lane]`,
    );

    return {
      left: lane.getAttribute("data-timeline-fade-left"),
      right: lane.getAttribute("data-timeline-fade-right"),
    };
  };

  const fadesBothEdges = async ({ canvasElement }: PlayContext) => {
    await expect(await fadesOf(canvasElement, "story-mobile")).toEqual({
      left: "true",
      right: "true",
    });
  };

  const fadesTheLeftEdge = async ({ canvasElement }: PlayContext) => {
    await expect(await fadesOf(canvasElement, "story-mobile")).toEqual({
      left: "true",
      right: "false",
    });
  };

  const fadesNeitherEdge = async ({ canvasElement }: PlayContext) => {
    await expect(await fadesOf(canvasElement, "story-billing")).toEqual({
      left: "false",
      right: "false",
    });
  };

  const opensTheRowMenu = async ({ canvasElement }: PlayContext) => {
    const button = await found(canvasElement, "[data-timeline-row-menu]");

    await userEvent.click(button);
    await found(canvasElement, '[role="menu"]');
  };

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Timeline row",
    render: template,
    args: { storyIds: ["story-mobile"], theme: "dark" },
  });
</script>

{#snippet template(args: RowStoryArgs)}
  {@const view = rowView(args)}
  <TimelineHarness theme={args.theme}>
    <TimelineMenu filter="live" ondismiss={fn()} onrestore={fn()} onretry={fn()}>
      {#snippet children(menuProps)}
        <div
          {...menuProps}
          class={cn("flex flex-col", TIMELINE_GUTTER_CLASS)}
          style:width="{LANE_WIDTH}px"
        >
          {#each args.storyIds ?? ["story-mobile"] as id (id)}
            {@const story = timelineStoryById(id)}
            <TimelineRow
              {story}
              scale={view.scale}
              laneWidth={LANE_WIDTH}
              moments={momentsOf({ story, range: view.range, state: args.momentsState })}
              now={TIMELINE_STORY_NOW}
            />
          {/each}
        </div>
      {/snippet}
    </TimelineMenu>
  </TimelineHarness>
{/snippet}

<Story name="Doing, with clustered moments" exportName="DoingClustered" />

<Story name="Waiting on someone" exportName="WaitingOn" args={{ storyIds: ["story-pricing"] }} />

<Story
  name="Machine and person titles"
  exportName="TitleSources"
  args={{ storyIds: ["story-mobile", "story-sso"] }}
/>

<Story name="Long title, no moments" exportName="LongTitle" args={{ storyIds: ["story-hiring"] }} />

<Story name="No emoji, untitled" exportName="Untitled" args={{ storyIds: ["story-untitled"] }} />

<Story name="Just started" exportName="JustStarted" args={{ storyIds: ["story-soc2"] }} />

<Story name="Done" exportName="Done" args={{ storyIds: ["story-launch"] }} />

<Story name="Quiet" exportName="Quiet" args={{ storyIds: ["story-evals"] }} />

<Story
  name="Quiet lately, fading toward today"
  exportName="QuietLately"
  args={{ storyIds: ["story-onboarding"] }}
/>

<Story
  name="Warming toward a Decision"
  exportName="WarmingToDecision"
  args={{ storyIds: ["story-billing", "story-launch"] }}
/>

<Story
  name="Bar starts offscreen, title sticks"
  exportName="StickyTitle"
  args={{ storyIds: ["story-roadmap", "story-launch"] }}
/>

<Story
  name="Moments still loading"
  exportName="MomentsLoading"
  args={{ momentsState: "loading" }}
/>

<Story name="Moments failed" exportName="MomentsFailed" args={{ momentsState: "error" }} />

<Story name="No moments in view" exportName="MomentsEmpty" args={{ momentsState: "empty" }} />

<Story name="Story actions button" exportName="RowMenu" play={opensTheRowMenu} />

<Story
  name="Custom zoom, between Month and Quarter"
  exportName="CustomZoom"
  args={{ storyIds: ["story-mobile", "story-billing"], spanDays: CUSTOM_SPAN_DAYS }}
/>

<Story
  name="Bars run past both edges"
  exportName="EdgeFadesBoth"
  args={{
    storyIds: ["story-mobile", "story-roadmap", "story-launch"],
    spanDays: PAST_SPAN_DAYS,
    atDaysAgo: PAST_AT_DAYS_AGO,
  }}
  play={fadesBothEdges}
/>

<Story
  name="Bars cut on the left only"
  exportName="EdgeFadeLeft"
  args={{ storyIds: ["story-mobile", "story-roadmap"] }}
  play={fadesTheLeftEdge}
/>

<Story
  name="Nothing cut, no fades"
  exportName="EdgeFadeNone"
  args={{ storyIds: ["story-billing", "story-sso"] }}
  play={fadesNeitherEdge}
/>

<Story
  name="Bars run past both edges, light"
  exportName="EdgeFadesBothLight"
  args={{
    theme: "light",
    storyIds: ["story-mobile", "story-roadmap", "story-launch"],
    spanDays: PAST_SPAN_DAYS,
    atDaysAgo: PAST_AT_DAYS_AGO,
  }}
/>

<Story
  name="Every phase"
  exportName="EveryPhase"
  args={{
    storyIds: [
      "story-pricing",
      "story-mobile",
      "story-billing",
      "story-sso",
      "story-onboarding",
      "story-evals",
      "story-launch",
    ],
  }}
/>

<Story
  name="Every phase, light"
  exportName="EveryPhaseLight"
  args={{
    theme: "light",
    storyIds: [
      "story-pricing",
      "story-mobile",
      "story-billing",
      "story-sso",
      "story-onboarding",
      "story-evals",
      "story-launch",
    ],
  }}
/>
