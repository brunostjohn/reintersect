<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { MOBILE_STORY, PRICING_STORY } from "$lib/components/stories/storiesFixtures";
  import PaneStoryLinePlayground from "./PaneStoryLinePlayground.svelte";
  import {
    PANE_STORIES_LONG,
    PANE_STORIES_ONE,
    PANE_STORIES_PERSON_TITLED,
    PANE_STORIES_SEVERAL,
    PANE_STORIES_UNTITLED,
  } from "./paneStoryLineFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Pane story line",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const page = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const showsLine = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.stories_pane_part_of())).toBeVisible();
    await expect(canvas.getByText(MOBILE_STORY.title)).toBeVisible();
  };

  const showsNoLine = async ({ canvasElement }: PlayContext) => {
    await waitFor(() =>
      expect(canvasElement.querySelector("[data-pane-story-line-playground]")).not.toBeNull(),
    );
    await expect(canvasElement.querySelector("[data-pane-story-line]")).toBeNull();
  };

  const opensMore = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: m.stories_pane_more_label({ count: 3 }) }),
    );
    await expect(await page(canvasElement).findByText(PRICING_STORY.title)).toBeVisible();
  };

  const opensMenu = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: m.stories_row_actions() }));
    await expect(await page(canvasElement).findByText(m.stories_pane_remove())).toBeVisible();
  };

  const removesStory = async (context: PlayContext) => {
    await opensMenu(context);
    await userEvent.click(page(context.canvasElement).getByText(m.stories_pane_remove()));
    await showsNoLine(context);
  };

  const removeFails = async (context: PlayContext) => {
    await opensMenu(context);
    await userEvent.click(page(context.canvasElement).getByText(m.stories_pane_remove()));
    await expect(
      await page(context.canvasElement).findByText(m.stories_pane_remove_failed()),
    ).toBeVisible();
  };
</script>

<Story name="Part of one story" play={showsLine}>
  <PaneStoryLinePlayground reads={PANE_STORIES_ONE} />
</Story>

<Story name="Part of one story, light" parameters={LIGHT} play={showsLine}>
  <PaneStoryLinePlayground reads={PANE_STORIES_ONE} />
</Story>

<Story name="Part of one story, person title">
  <PaneStoryLinePlayground reads={PANE_STORIES_PERSON_TITLED} />
</Story>

<Story name="Part of several stories" play={showsLine}>
  <PaneStoryLinePlayground reads={PANE_STORIES_SEVERAL} />
</Story>

<Story name="Part of several stories, light" parameters={LIGHT}>
  <PaneStoryLinePlayground reads={PANE_STORIES_SEVERAL} />
</Story>

<Story name="More stories open" play={opensMore}>
  <PaneStoryLinePlayground reads={PANE_STORIES_SEVERAL} />
</Story>

<Story name="More stories open, light" parameters={LIGHT} play={opensMore}>
  <PaneStoryLinePlayground reads={PANE_STORIES_SEVERAL} />
</Story>

<Story name="Menu open" play={opensMenu}>
  <PaneStoryLinePlayground reads={PANE_STORIES_ONE} />
</Story>

<Story name="Not part of this story" play={removesStory}>
  <PaneStoryLinePlayground reads={PANE_STORIES_ONE} />
</Story>

<Story name="Not part of this story fails" play={removeFails}>
  <PaneStoryLinePlayground reads={PANE_STORIES_ONE} failRemoves />
</Story>

<Story name="Long title">
  <PaneStoryLinePlayground reads={PANE_STORIES_LONG} />
</Story>

<Story name="Untitled story">
  <PaneStoryLinePlayground reads={PANE_STORIES_UNTITLED} />
</Story>

<Story name="Not part of any story" play={showsNoLine}>
  <PaneStoryLinePlayground reads={[]} />
</Story>

<Story name="Loading" play={showsNoLine}>
  <PaneStoryLinePlayground reads="loading" />
</Story>

<Story name="Error" play={showsNoLine}>
  <PaneStoryLinePlayground reads="error" />
</Story>

<Story name="Phone, part of several stories" globals={PHONE}>
  <PaneStoryLinePlayground reads={PANE_STORIES_SEVERAL} />
</Story>
