<script module lang="ts">
  import type { ViewResources } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerSlackLines from "./ViewerSlackLines.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

  const FROM_SLACK: ViewResources = {
    ...EMPTY_VIEWER_RESOURCES,
    slack: { post_1: { originChannelName: "rocicorp-partners" } },
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Slack lines",
    component: ViewerSlackLines,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="From a Slack channel"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("From #rocicorp-partners in Slack")).toBeVisible();
    await expect(canvas.queryByRole("note")).toBeNull();
  }}
>
  <ViewerStoryFrame resources={FROM_SLACK}>
    <ViewerSlackLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Nothing to show"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-slack")).toBeNull();
  }}
>
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerSlackLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>
