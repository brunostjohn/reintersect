<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import StoryGuidancePlayground from "./StoryGuidancePlayground.svelte";
  import {
    GUIDANCE_FULL,
    GUIDANCE_LINES,
    GUIDANCE_NEAR_LIMIT,
    GUIDANCE_NEW_LINE,
  } from "./storyGuidanceFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Stories/Story guidance sheet",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const LIGHT = { darkMode: { current: "light" } };

  const PHONE = { viewport: { value: "mobile2", isRotated: false } };

  const sheet = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

  const lineText = (canvasElement: HTMLElement, guidanceId: string) =>
    waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector<HTMLElement>(
        `[data-story-guidance-line="${guidanceId}"] [data-story-guidance-text]`,
      );

      if (element === null) throw new Error(`Line ${guidanceId} isn't rendered yet`);

      return element;
    });

  const showsLines = async ({ canvasElement }: PlayContext) => {
    const body = sheet(canvasElement);

    await expect(await body.findByText(GUIDANCE_LINES[3].text)).toBeVisible();
    await expect(body.getByText(m.stories_page_guidance_you())).toBeVisible();
  };

  const editsFirstLine = async ({ canvasElement }: PlayContext) => {
    const body = sheet(canvasElement);

    await userEvent.click(await lineText(canvasElement, GUIDANCE_NEAR_LIMIT[0].id));

    const editor = await body.findByRole("textbox", {
      name: m.stories_page_guidance_edit_label(),
    });

    await waitFor(() => expect(editor).toHaveFocus());
    await expect(body.getByText(m.stories_page_guidance_chars_left({ count: 20 }))).toBeVisible();
  };

  const saveFails = async ({ canvasElement }: PlayContext) => {
    const body = sheet(canvasElement);

    await userEvent.click(await lineText(canvasElement, GUIDANCE_LINES[3].id));

    const editor = await body.findByRole("textbox", {
      name: m.stories_page_guidance_edit_label(),
    });

    await waitFor(() => expect(editor).toHaveFocus());
    await userEvent.type(editor, " Keep it short.{Enter}", { skipClick: true });
    await expect(await body.findByText(m.stories_page_guidance_edit_failed())).toBeVisible();
  };

  const everyoneGroup = (canvasElement: HTMLElement, part: string) =>
    waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector<HTMLElement>(
        `[data-story-guidance-group="story"] ${part}`,
      );

      if (element === null) throw new Error(`${part} isn't rendered yet`);

      return element;
    });

  const openComposer = async (canvasElement: HTMLElement) => {
    await userEvent.click(await everyoneGroup(canvasElement, "[data-story-guidance-add]"));

    const composer = await sheet(canvasElement).findByRole("textbox", {
      name: m.stories_page_guidance_add_label(),
    });

    await waitFor(() => expect(composer).toHaveFocus());

    return composer;
  };

  const opensComposer = async ({ canvasElement }: PlayContext) => {
    await openComposer(canvasElement);
  };

  const submitsNewLine = async ({ canvasElement }: PlayContext) => {
    const composer = await openComposer(canvasElement);

    await userEvent.type(composer, `${GUIDANCE_NEW_LINE}{Enter}`, { skipClick: true });
  };

  const addsLine = async (context: PlayContext) => {
    await submitsNewLine(context);
    await expect(await sheet(context.canvasElement).findByText(GUIDANCE_NEW_LINE)).toBeVisible();
  };

  const addsNearTheCap = async (context: PlayContext) => {
    await openComposer(context.canvasElement);
    await expect(
      sheet(context.canvasElement).getByText(m.stories_page_guidance_chars_left({ count: 20 })),
    ).toBeVisible();
  };

  const showsFull = async ({ canvasElement }: PlayContext) => {
    await expect(await everyoneGroup(canvasElement, "[data-story-guidance-full]")).toBeVisible();
    await expect(
      canvasElement.ownerDocument.querySelector(
        '[data-story-guidance-group="story"] [data-story-guidance-add]',
      ),
    ).toBeNull();
  };

  const keepsTheDraft = async (context: PlayContext) => {
    await expect(
      await sheet(context.canvasElement).findByDisplayValue(GUIDANCE_NEW_LINE),
    ).toBeVisible();
  };

  const addFails = async (context: PlayContext) => {
    await submitsNewLine(context);
    await expect(
      await sheet(context.canvasElement).findByText(m.stories_page_guidance_add_failed()),
    ).toBeVisible();
    await keepsTheDraft(context);
  };

  const addRefused = async (context: PlayContext) => {
    await submitsNewLine(context);
    await expect(
      await everyoneGroup(
        context.canvasElement,
        "[data-story-guidance-composer] [data-story-guidance-full]",
      ),
    ).toBeVisible();
    await keepsTheDraft(context);
  };
</script>

<Story name="Populated" play={showsLines}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Populated, light" parameters={LIGHT} play={showsLines}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Everyone only">
  <StoryGuidancePlayground reads={GUIDANCE_LINES.slice(0, 5)} />
</Story>

<Story name="Editing near the character budget" play={editsFirstLine}>
  <StoryGuidancePlayground reads={GUIDANCE_NEAR_LIMIT} />
</Story>

<Story name="Editing near the character budget, light" parameters={LIGHT} play={editsFirstLine}>
  <StoryGuidancePlayground reads={GUIDANCE_NEAR_LIMIT} />
</Story>

<Story name="Save fails" play={saveFails}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} fail="save" />
</Story>

<Story name="Adding a line" play={opensComposer}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Adding a line, light" parameters={LIGHT} play={opensComposer}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Added a line" play={addsLine}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Adding to an empty sheet" play={addsLine}>
  <StoryGuidancePlayground reads="empty" />
</Story>

<Story name="Adding to an empty sheet, light" parameters={LIGHT} play={addsLine}>
  <StoryGuidancePlayground reads="empty" />
</Story>

<Story name="Adding near the cap" play={addsNearTheCap}>
  <StoryGuidancePlayground reads={GUIDANCE_NEAR_LIMIT} />
</Story>

<Story name="Adding near the cap, light" parameters={LIGHT} play={addsNearTheCap}>
  <StoryGuidancePlayground reads={GUIDANCE_NEAR_LIMIT} />
</Story>

<Story name="Full" play={showsFull}>
  <StoryGuidancePlayground reads={GUIDANCE_FULL} />
</Story>

<Story name="Full, light" parameters={LIGHT} play={showsFull}>
  <StoryGuidancePlayground reads={GUIDANCE_FULL} />
</Story>

<Story name="Add refused, no room" play={addRefused}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} fail="full" />
</Story>

<Story name="Add refused, no room, light" parameters={LIGHT} play={addRefused}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} fail="full" />
</Story>

<Story name="Add fails" play={addFails}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} fail="add" />
</Story>

<Story name="Add fails, light" parameters={LIGHT} play={addFails}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} fail="add" />
</Story>

<Story name="Phone, adding a line" globals={PHONE} play={opensComposer}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Empty">
  <StoryGuidancePlayground reads="empty" />
</Story>

<Story name="Empty, light" parameters={LIGHT}>
  <StoryGuidancePlayground reads="empty" />
</Story>

<Story name="Loading">
  <StoryGuidancePlayground reads="loading" />
</Story>

<Story name="Error">
  <StoryGuidancePlayground reads="error" />
</Story>

<Story name="Error, light" parameters={LIGHT}>
  <StoryGuidancePlayground reads="error" />
</Story>

<Story name="Phone" globals={PHONE}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>

<Story name="Phone, light" parameters={LIGHT} globals={PHONE}>
  <StoryGuidancePlayground reads={GUIDANCE_LINES} />
</Story>
