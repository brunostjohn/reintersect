<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerComposerSlot from "./ViewerComposerSlot.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Composer slot",
    component: ViewerComposerSlot,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Slack channel"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Reply in Slack. Your message shows up in this conversation under your name.",
      ),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider="slack" /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Discord channel"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Reply in Discord. Your message shows up in this conversation under your name.",
      ),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider="discord" /></ViewerStoryFrame>
</Story>

<Story asChild name="Another workspace">
  <ViewerStoryFrame><ViewerComposerSlot provider={null} /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Chat, Slack channel"
  play={async ({ canvasElement }) => {
    const slot = within(canvasElement).getByTestId("connect-viewer-chat-reply-slot");

    await expect(slot).toHaveTextContent(
      "Reply in Slack. Your message shows up here under your name.",
    );
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider="slack" surface="chat" /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Chat, Discord channel"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Reply in Discord. Your message shows up here under your name.",
      ),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider="discord" surface="chat" /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Chat, another workspace"
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Messages from your workspace show up here under each author's name.",
      ),
    ).toBeVisible();
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider={null} surface="chat" /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const slot = within(canvasElement).getByTestId("connect-viewer-composer-slot");
    await expect(slot).toBeVisible();
    await expect(within(slot).queryByRole("link")).toBeNull();
  }}
>
  <ViewerStoryFrame><ViewerComposerSlot provider="slack" /></ViewerStoryFrame>
</Story>
