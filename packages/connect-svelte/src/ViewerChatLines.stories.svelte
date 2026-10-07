<script module lang="ts">
  import type { ViewResources } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerChatLines from "./ViewerChatLines.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

  const FROM_SLACK: ViewResources = {
    ...EMPTY_VIEWER_RESOURCES,
    chat: { post_1: { provider: "slack", originChannelName: "rocicorp-partners" } },
  };

  const FROM_DISCORD: ViewResources = {
    ...EMPTY_VIEWER_RESOURCES,
    chat: { post_1: { provider: "discord", originChannelName: "community-help" } },
  };

  const FROM_SLACK_ONLY_TABLE: ViewResources = {
    ...EMPTY_VIEWER_RESOURCES,
    slack: { post_1: { originChannelName: "rocicorp-partners" } },
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat lines",
    component: ViewerChatLines,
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
    <ViewerChatLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="From a Discord channel"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("From #community-help in Discord")).toBeVisible();
    await expect(canvasElement.querySelector("svg.lucide-discord")).not.toBeNull();
  }}
>
  <ViewerStoryFrame resources={FROM_DISCORD}>
    <ViewerChatLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="From a Slack channel on an older backend"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("From #rocicorp-partners in Slack"),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={FROM_SLACK_ONLY_TABLE}>
    <ViewerChatLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Nothing to show"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-chat-origin")).toBeNull();
  }}
>
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerChatLines itemId="post_1" />
  </ViewerStoryFrame>
</Story>
