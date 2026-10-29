<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import {
    MANY_STORIES,
    MOBILE_STORY,
    ONBOARDING_STORY,
    POPULATED_STORIES,
    PRICING_STORY,
  } from "$lib/components/stories/storiesFixtures";
  import StoryMergePlayground from "./StoryMergePlayground.svelte";
  import { STORY_MERGE_SHOWN } from "./storyMerge";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story merge picker",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const SOURCE = { storyId: MOBILE_STORY.id, title: MOBILE_STORY.title };

  const dialog = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const option = (canvasElement: HTMLElement, storyId: string) =>
    waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector<HTMLElement>(
        `[data-story-merge-option="${storyId}"]`,
      );

      if (element === null) throw new Error(`Option ${storyId} isn't rendered yet`);

      return element;
    });

  const confirmsPricing = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await option(canvasElement, PRICING_STORY.id));
    await expect(
      await dialog(canvasElement).findByText(
        m.stories_page_merge_confirm_title({ target: PRICING_STORY.title }),
      ),
    ).toBeVisible();
  };

  const refusesOnboarding = async ({ canvasElement }: PlayContext) => {
    await userEvent.click(await option(canvasElement, ONBOARDING_STORY.id));
    await userEvent.click(
      await dialog(canvasElement).findByRole("button", { name: m.stories_page_merge_confirm() }),
    );
    await expect(
      await dialog(canvasElement).findByText(
        m.stories_page_merge_refused({ target: ONBOARDING_STORY.title }),
      ),
    ).toBeVisible();
  };

  const searchesForNothing = async ({ canvasElement }: PlayContext) => {
    const body = dialog(canvasElement);

    await userEvent.type(
      await body.findByPlaceholderText(m.stories_page_merge_search()),
      "parking garage",
    );
    await expect(
      await body.findByText(m.stories_no_results({ query: "parking garage" })),
    ).toBeVisible();
  };

  const showsAtMostAPage = async ({ canvasElement }: PlayContext) => {
    await option(canvasElement, MANY_STORIES[0].id);
    await expect(
      canvasElement.ownerDocument.querySelectorAll("[data-story-merge-option]").length,
    ).toBe(STORY_MERGE_SHOWN);
  };
</script>

<Story name="Picker">
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Picker, light" parameters={LIGHT}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Confirm" play={confirmsPricing}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Confirm, light" parameters={LIGHT} play={confirmsPricing}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Merging" play={confirmsPricing}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} pending />
</Story>

<Story name="Refused, fewer people can see it" play={refusesOnboarding}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} narrower={[ONBOARDING_STORY.id]} />
</Story>

<Story name="Refused, fewer people can see it, light" parameters={LIGHT} play={refusesOnboarding}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} narrower={[ONBOARDING_STORY.id]} />
</Story>

<Story name="No results" play={searchesForNothing}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Only this story">
  <StoryMergePlayground rows={[MOBILE_STORY]} {...SOURCE} />
</Story>

<Story name="Only this story, light" parameters={LIGHT}>
  <StoryMergePlayground rows={[MOBILE_STORY]} {...SOURCE} />
</Story>

<Story name="Loading">
  <StoryMergePlayground rows="loading" {...SOURCE} />
</Story>

<Story name="Error">
  <StoryMergePlayground rows="error" {...SOURCE} />
</Story>

<Story name="Error, light" parameters={LIGHT}>
  <StoryMergePlayground rows="error" {...SOURCE} />
</Story>

<Story name="Many stories, first page only" play={showsAtMostAPage}>
  <StoryMergePlayground rows={MANY_STORIES} storyId={MOBILE_STORY.id} title={MOBILE_STORY.title} />
</Story>

<Story name="Phone" globals={PHONE}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} />
</Story>

<Story name="Phone, refused" globals={PHONE} play={refusesOnboarding}>
  <StoryMergePlayground rows={POPULATED_STORIES} {...SOURCE} narrower={[ONBOARDING_STORY.id]} />
</Story>
