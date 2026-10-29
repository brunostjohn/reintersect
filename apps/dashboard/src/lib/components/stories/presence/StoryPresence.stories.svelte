<script module lang="ts">
  import type { StoryPresenceEntry } from "./storyPresence";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import StoryScreenPlayground from "$lib/components/stories/page/StoryScreenPlayground.svelte";
  import {
    SCREEN_PRESENCE_AGENT_WRITING,
    SCREEN_PRESENCE_BUSY,
    SCREEN_PRESENCE_CROWD,
    SCREEN_PRESENCE_PEOPLE,
    SCREEN_STORY_ID,
  } from "$lib/components/stories/page/storyScreenFixtures";
  import StoryPresence from "./StoryPresence.svelte";
  import { STORY_PRESENCE_LISTED } from "./storyPresence";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story presence",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const counts =
    (count: number) =>
    async ({ canvasElement }: PlayContext) => {
      await expect(
        await within(canvasElement).findByRole("button", {
          name: m.stories_page_presence_count({ count }),
        }),
      ).toBeVisible();
    };

  const tapOpensNames = async ({ canvasElement }: PlayContext) => {
    const button = await within(canvasElement).findByRole("button", {
      name: m.stories_page_presence_count({ count: SCREEN_PRESENCE_PEOPLE.length }),
    });

    await userEvent.pointer([{ keys: "[TouchA]", target: button }]);
    await expect(
      await within(document.body).findByText(m.stories_page_presence_label()),
    ).toBeVisible();
  };

  const listsTheFirstTwenty = async ({ canvasElement }: PlayContext) => {
    const button = await within(canvasElement).findByRole("button", {
      name: m.stories_page_presence_count({ count: SCREEN_PRESENCE_BUSY.length }),
    });

    await userEvent.click(button);
    await expect(
      await within(document.body).findByText(
        m.stories_page_presence_more({
          count: SCREEN_PRESENCE_BUSY.length - STORY_PRESENCE_LISTED,
        }),
      ),
    ).toBeVisible();
  };
</script>

{#snippet presence(entries: ReadonlyArray<StoryPresenceEntry>)}
  <StoryScreenPlayground>
    <div class="flex p-8">
      <StoryPresence storyId={SCREEN_STORY_ID} {entries} />
    </div>
  </StoryScreenPlayground>
{/snippet}

<Story
  asChild
  name="Empty"
  play={async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-story-presence]")).toBeNull();
  }}
>
  {@render presence([])}
</Story>

<Story asChild name="People" play={counts(SCREEN_PRESENCE_PEOPLE.length)}>
  {@render presence(SCREEN_PRESENCE_PEOPLE)}
</Story>

<Story asChild name="More than three" play={counts(SCREEN_PRESENCE_CROWD.length)}>
  {@render presence(SCREEN_PRESENCE_CROWD)}
</Story>

<Story asChild name="Busy story, 40 here" exportName="BusyStory" play={listsTheFirstTwenty}>
  {@render presence(SCREEN_PRESENCE_BUSY)}
</Story>

<Story asChild name="Agent writing" play={counts(SCREEN_PRESENCE_AGENT_WRITING.length)}>
  {@render presence(SCREEN_PRESENCE_AGENT_WRITING)}
</Story>

<Story asChild name="Light" parameters={LIGHT}>
  {@render presence(SCREEN_PRESENCE_AGENT_WRITING)}
</Story>

<Story asChild name="Tap opens the names" play={tapOpensNames}>
  {@render presence(SCREEN_PRESENCE_PEOPLE)}
</Story>
