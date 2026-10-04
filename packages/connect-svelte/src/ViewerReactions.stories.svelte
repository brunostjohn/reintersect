<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import ViewerReactions from "./ViewerReactions.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { RICH_RESOURCES } from "./viewerContentFixtures";
  import { storyReaction } from "./viewerStoryFixtures";

  const EVERYDAY = [storyReaction("👍", 12), storyReaction("🎉", 1), storyReaction("👀", 3)];

  const CROWDED = [storyReaction("🚀", 27), storyReaction("❤️", 2)];

  const CUSTOM = [
    storyReaction("custom:emoji_shipit", 2),
    storyReaction("custom:emoji_gone", 1),
    { emoji: "🙌", count: 2, names: [] },
  ];

  const { Story } = defineMeta({
    title: "Connect/Viewer/Reactions",
    component: ViewerReactions,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Names on hover and focus"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("👍, 12 reactions")).toBeVisible();
    await userEvent.tab();
    await waitFor(() =>
      expect(within(document.body).getByTestId("connect-viewer-reaction-names")).toBeVisible(),
    );
    await expect(within(document.body).getByText("Aaron Boodman · Rocicorp")).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerReactions reactions={EVERYDAY} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="More people than names"
  play={async ({ canvasElement }) => {
    await userEvent.tab();
    await waitFor(() => expect(within(document.body).getByText("and 7 more")).toBeVisible());
    await expect(within(canvasElement).getByLabelText("🚀, 27 reactions")).toBeVisible();
  }}
>
  <ViewerStoryFrame>
    <ViewerReactions reactions={CROWDED} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Custom, deleted and unnamed reactions"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText(":shipit:, 2 reactions")).toBeVisible();
    await expect(canvas.getByLabelText("Unavailable custom emoji, 1 reaction")).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={RICH_RESOURCES}>
    <ViewerReactions reactions={CUSTOM} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="On an index card"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "👍, 12 reactions" })).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerReactions reactions={EVERYDAY} interactive={false} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="No reactions"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("list", { name: "Reactions" })).toBeNull();
  }}
>
  <ViewerStoryFrame>
    <ViewerReactions reactions={[]} />
  </ViewerStoryFrame>
</Story>
