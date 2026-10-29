<script module lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, waitFor, within } from "storybook/test";
  import StoriesList from "$lib/components/stories/list/StoriesList.svelte";
  import StoriesListMenu from "$lib/components/stories/list/StoriesListMenu.svelte";
  import StoryRow from "$lib/components/stories/list/StoryRow.svelte";
  import StoriesPlayground from "$lib/components/stories/StoriesPlayground.svelte";
  import {
    POPULATED_STORIES,
    STORY_NOW,
    storyChip,
    storyFaces,
  } from "$lib/components/stories/storiesFixtures";
  import TimelineHarness from "$lib/components/stories/timeline/TimelineHarness.svelte";
  import TimelineMenu from "$lib/components/stories/timeline/TimelineMenu.svelte";
  import { TIMELINE_GUTTER_CLASS } from "$lib/components/stories/timeline/timelineLayout";
  import {
    createTimelineScale,
    domainAt,
    renderWindow,
    TIMELINE_DAY_MS,
    TIMELINE_RENDER_SPANS,
    TODAY_RATIO,
    ZOOM_SPAN_DAYS,
  } from "$lib/components/stories/timeline/timelineScale";
  import { COMPOSE_ROWS } from "./storyComposeFixtures";
  import TimelineComposeRow from "./TimelineComposeRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Find a thread/Rows",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  interface ListRowsOptions {
    readonly rows: ReadonlyArray<StoryPageRow>;
    readonly width?: string;
  }

  interface TimelineRowsOptions {
    readonly rows: ReadonlyArray<StoryPageRow>;
    readonly theme?: StoryTheme;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const LANE_WIDTH = 880;

  const ALL_STATES = [
    COMPOSE_ROWS.finding,
    COMPOSE_ROWS.writing,
    COMPOSE_ROWS.empty,
    COMPOSE_ROWS.failed,
  ];

  const IN_THE_LIST = [COMPOSE_ROWS.finding, COMPOSE_ROWS.failed, ...POPULATED_STORIES];

  const TIMELINE_SCALE = createTimelineScale({
    domain: renderWindow(
      domainAt({
        span: ZOOM_SPAN_DAYS.month * TIMELINE_DAY_MS,
        at: STORY_NOW,
        ratio: TODAY_RATIO,
      }),
    ),
    width: LANE_WIDTH * TIMELINE_RENDER_SPANS,
  });

  const onretry = fn();

  const ondismiss = fn();

  const onrestore = fn();

  const onclearsearch = fn();

  const readsEveryState = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_thread_finding())).toBeVisible();
    await expect(await canvas.findByText(m.stories_thread_writing())).toBeVisible();
    await expect(await canvas.findByText(m.stories_thread_empty())).toBeVisible();
    await expect(await canvas.findByText(m.stories_thread_failed())).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-story-compose-spinner]")).toHaveLength(2);
    await expect(canvasElement.querySelectorAll("[data-story-compose-actions]")).toHaveLength(2);
  };

  const retriesFromTheRow = async ({ canvasElement }: PlayContext) => {
    const actions = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-story-row="${COMPOSE_ROWS.failed.id}"] [data-story-compose-actions]`,
      );

      if (found === null) throw new Error("Missing the row actions");

      return found;
    });

    await userEvent.click(
      within(actions).getByRole("button", { name: m.common_actions_try_again() }),
    );
    await expect(onretry).toHaveBeenCalledWith(COMPOSE_ROWS.failed.id);
  };

  const offersTryAgainInTheMenu = async ({ canvasElement }: PlayContext) => {
    const button = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-story-row="${COMPOSE_ROWS.failed.id}"] [data-story-row-menu]`,
      );

      if (found === null) throw new Error("Missing the row menu button");

      return found;
    });

    await userEvent.click(button);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.common_actions_try_again(),
      }),
    ).toBeVisible();
  };

  const sweepsAtToday = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-story-compose-track]")).toHaveLength(2),
    );
    await expect(canvasElement.querySelectorAll("[data-story-compose-actions]")).toHaveLength(2);
  };
</script>

{#snippet listRows({ rows, width = "56rem" }: ListRowsOptions)}
  <StoriesPlayground rows={POPULATED_STORIES} {width}>
    <StoriesListMenu filter="live" {ondismiss} {onrestore} {onretry}>
      {#snippet children(menuProps)}
        <div {...menuProps} class="p-4 sm:p-8">
          {#each rows as story, index (story.id)}
            <StoryRow
              {story}
              chip={storyChip(story)}
              faces={storyFaces(story)}
              previous={index === 0 ? undefined : rows[index - 1]}
              {onretry}
              {ondismiss}
            />
          {/each}
        </div>
      {/snippet}
    </StoriesListMenu>
  </StoriesPlayground>
{/snippet}

{#snippet timelineRows({ rows, theme = "dark" }: TimelineRowsOptions)}
  <TimelineHarness {theme}>
    <TimelineMenu filter="live" {ondismiss} {onrestore} {onretry}>
      {#snippet children(menuProps)}
        <div
          {...menuProps}
          class={cn("flex flex-col", TIMELINE_GUTTER_CLASS)}
          style:width="{LANE_WIDTH}px"
        >
          {#each rows as story (story.id)}
            {#if story.composeState !== null}
              <TimelineComposeRow
                {story}
                compose={story.composeState}
                scale={TIMELINE_SCALE}
                laneWidth={LANE_WIDTH}
                now={STORY_NOW}
                {onretry}
                {ondismiss}
              />
            {/if}
          {/each}
        </div>
      {/snippet}
    </TimelineMenu>
  </TimelineHarness>
{/snippet}

<Story name="List, finding"> {@render listRows({ rows: [COMPOSE_ROWS.finding] })} </Story>

<Story name="List, writing"> {@render listRows({ rows: [COMPOSE_ROWS.writing] })} </Story>

<Story name="List, couldn't find conversations">
  {@render listRows({ rows: [COMPOSE_ROWS.empty] })}
</Story>

<Story name="List, couldn't make the story" play={retriesFromTheRow}>
  {@render listRows({ rows: [COMPOSE_ROWS.failed] })}
</Story>

<Story name="List, every state" play={readsEveryState}>
  {@render listRows({ rows: ALL_STATES })}
</Story>

<Story name="List, every state, light" parameters={LIGHT}>
  {@render listRows({ rows: ALL_STATES })}
</Story>

<Story name="List, every state, narrow">
  {@render listRows({ rows: ALL_STATES, width: "24rem" })}
</Story>

<Story name="List, Try again in the row menu" play={offersTryAgainInTheMenu}>
  {@render listRows({ rows: ALL_STATES })}
</Story>

<Story name="List, among other stories">
  <StoriesPlayground rows={IN_THE_LIST} width="72rem">
    <div class="p-8">
      <StoriesList filter="live" q={undefined} query="" retryEpoch={0} {onretry} {onclearsearch} />
    </div>
  </StoriesPlayground>
</Story>

<Story name="Timeline, finding"> {@render timelineRows({ rows: [COMPOSE_ROWS.finding] })} </Story>

<Story name="Timeline, writing"> {@render timelineRows({ rows: [COMPOSE_ROWS.writing] })} </Story>

<Story name="Timeline, couldn't find conversations">
  {@render timelineRows({ rows: [COMPOSE_ROWS.empty] })}
</Story>

<Story name="Timeline, couldn't make the story">
  {@render timelineRows({ rows: [COMPOSE_ROWS.failed] })}
</Story>

<Story name="Timeline, every state" play={sweepsAtToday}>
  {@render timelineRows({ rows: ALL_STATES })}
</Story>

<Story name="Timeline, every state, light">
  {@render timelineRows({ rows: ALL_STATES, theme: "light" })}
</Story>
