<script module lang="ts">
  import type { StoryPhaseChangeRow } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { LiveScenario } from "$lib/components/stories/live/storyLiveFixtures";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryScreenPlayground from "$lib/components/stories/page/StoryScreenPlayground.svelte";
  import {
    SCREEN_PHASE_CHANGES,
    SCREEN_STORY_ID,
  } from "$lib/components/stories/page/storyScreenFixtures";
  import StoryHistoryPanel from "./StoryHistoryPanel.svelte";
  import { STORY_HISTORY_PREVIEW } from "./storyHistory";
  import { HISTORY_ENTRIES, longHistoryEntries } from "./storyHistoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Aside/History",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const ASIDE = "19rem";

  const MULTI_MONTH = [...longHistoryEntries(30, 4), ...HISTORY_ENTRIES];

  const items = (canvasElement: HTMLElement) =>
    canvasElement.querySelectorAll("[data-story-history-item]").length;

  const pagesThrough = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(items(canvasElement)).toBe(STORY_HISTORY_PREVIEW));
    await expect(canvasElement.querySelector("[data-moment-kind], svg[role='img']")).not.toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: m.stories_page_history_show_all() }));
    await waitFor(() => expect(items(canvasElement)).toBeGreaterThan(STORY_HISTORY_PREVIEW));
  };

  const locksGatedItems = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.stories_page_history_show_all() }),
    );
    await waitFor(() =>
      expect(
        canvas.getAllByRole("button", {
          name: m.editor_stories_gate_tooltip_circle({ circle: "Design" }),
        }).length,
      ).toBeGreaterThan(0),
    );
  };

  const expandsLongEntries = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const expandButtons = () =>
      canvas.queryAllByRole("button", { name: m.stories_page_history_expand() });
    const [expand] = await canvas.findAllByRole("button", {
      name: m.stories_page_history_expand(),
    });
    const clamped = expandButtons().length;

    expand?.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(expandButtons()).toHaveLength(clamped - 1));
  };

  const labelsMonths = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.stories_page_history_show_all() }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-story-history-month]").length).toBeGreaterThan(
        1,
      ),
    );
  };

  const rendersNothing = async ({ canvasElement }: PlayContext) => {
    await expect(canvasElement.querySelector("[data-story-history]")).toBeNull();
  };
</script>

{#snippet panel(
  blocks: ReadonlyArray<JSONContent>,
  phaseChanges: ReadonlyArray<StoryPhaseChangeRow>,
  sources: LiveScenario = "populated",
)}
  <StoryScreenPlayground width={ASIDE} {sources}>
    <div class="px-4 py-8">
      <StoryHistoryPanel storyId={SCREEN_STORY_ID} {blocks} {phaseChanges} />
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story asChild name="Mixed kinds" play={pagesThrough}>
  {@render panel(HISTORY_ENTRIES, SCREEN_PHASE_CHANGES)}
</Story>

<Story asChild name="Gated entries" play={locksGatedItems}>
  {@render panel(HISTORY_ENTRIES, SCREEN_PHASE_CHANGES)}
</Story>

<Story asChild name="Long entries" play={expandsLongEntries}>
  {@render panel(HISTORY_ENTRIES, [])}
</Story>

<Story asChild name="Many months" play={labelsMonths}>
  {@render panel(MULTI_MONTH, SCREEN_PHASE_CHANGES)}
</Story>

<Story asChild name="Entries only"> {@render panel(HISTORY_ENTRIES, [], "empty")} </Story>

<Story asChild name="Moments failed to load">
  {@render panel(HISTORY_ENTRIES, SCREEN_PHASE_CHANGES, "error")}
</Story>

<Story asChild name="Waiting for moments" play={rendersNothing}>
  {@render panel(HISTORY_ENTRIES, SCREEN_PHASE_CHANGES, "loading")}
</Story>

<Story asChild name="Empty" play={rendersNothing}> {@render panel([], [], "empty")} </Story>

<Story asChild name="Light" parameters={LIGHT}>
  {@render panel(HISTORY_ENTRIES, SCREEN_PHASE_CHANGES)}
</Story>
