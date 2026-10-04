<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerPostCard from "./ViewerPostCard.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import {
    DECIDED_SUMMARY,
    DECISION,
    LONG_PREVIEW_SUMMARY,
    STORY_HREF,
    UNANSWERED_SUMMARY,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Post card",
    component: ViewerPostCard,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Resolved with a decision"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: DECIDED_SUMMARY.title })).toHaveAttribute(
      "href",
      STORY_HREF,
    );
    await expect(canvas.getByText("Resolved")).toBeVisible();
    await expect(canvas.getByText(DECISION.title)).toBeVisible();
    await expect(canvas.getByText("7 replies")).toBeVisible();
    await expect(canvas.getByLabelText("👀, 3 reactions")).toBeVisible();
  }}
>
  <ViewerStoryFrame
    ><ViewerPostCard conversation={DECIDED_SUMMARY} href={STORY_HREF} /></ViewerStoryFrame
  >
</Story>

<Story
  asChild
  name="Long preview that fades"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText("Resolved")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerPostCard conversation={LONG_PREVIEW_SUMMARY} href={STORY_HREF} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="No replies or reactions"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText(/replies?$/)).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerPostCard conversation={UNANSWERED_SUMMARY} href={STORY_HREF} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Phone width" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame
    ><ViewerPostCard conversation={DECIDED_SUMMARY} href={STORY_HREF} /></ViewerStoryFrame
  >
</Story>
