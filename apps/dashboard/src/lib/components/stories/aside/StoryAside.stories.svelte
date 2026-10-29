<script module lang="ts">
  import type { LiveScenario } from "$lib/components/stories/live/storyLiveFixtures";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor, within } from "storybook/test";
  import StoryScreenPlayground from "$lib/components/stories/page/StoryScreenPlayground.svelte";
  import {
    SCREEN_PHASE_CHANGES,
    screenStory,
  } from "$lib/components/stories/page/storyScreenFixtures";
  import StoryAside from "./StoryAside.svelte";
  import { HISTORY_ENTRIES } from "./storyHistoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Aside/Context",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const ASIDE = "19rem";

  const STORY = screenStory();

  const QUIET_STORY = screenStory({
    phase: "quiet",
    waitingOnMemberIds: [],
    participantMemberIds: [],
    whereStands: null,
  });

  const OUTSIDE_STORY = screenStory({
    waitingOnMemberIds: [],
    waitingOnPersonIds: ["person-dana", "person-sam"],
    waitingOnProbablePersonIds: ["person-sam"],
  });

  const showsEveryPanel = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-story-live-block]").length).toBe(5),
    );
    await expect(
      canvas.getByRole("heading", { name: m.stories_page_status_title() }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: m.stories_page_history_title() }),
    ).toBeVisible();
  };

  const showsOnlyStatus = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("heading", { name: m.stories_page_status_title() }),
    ).toBeVisible();
    await expect(canvasElement.querySelector("[data-story-live-block]")).toBeNull();
    await expect(canvasElement.querySelector("[data-story-history]")).toBeNull();
  };
</script>

{#snippet aside(
  story: ReturnType<typeof screenStory>,
  sources: LiveScenario,
  withHistory = true,
)}
  <StoryScreenPlayground width={ASIDE} {sources}>
    <div class="px-4 py-8">
      <StoryAside
        {story}
        phaseChanges={withHistory ? SCREEN_PHASE_CHANGES : []}
        historyBlocks={withHistory ? HISTORY_ENTRIES : []}
      />
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story asChild name="Populated" play={showsEveryPanel}> {@render aside(STORY, "populated")} </Story>

<Story asChild name="Many sources">{@render aside(STORY, "many")}</Story>

<Story asChild name="Waiting on outside people">{@render aside(OUTSIDE_STORY, "populated")}</Story>

<Story asChild name="Empty" play={showsOnlyStatus}>
  {@render aside(QUIET_STORY, "empty", false)}
</Story>

<Story asChild name="Loading" play={showsOnlyStatus}>
  {@render aside(STORY, "loading", false)}
</Story>

<Story asChild name="Failed">{@render aside(STORY, "error")}</Story>

<Story asChild name="Light" parameters={LIGHT}>{@render aside(STORY, "populated")}</Story>
