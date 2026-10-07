<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerCircleHeader from "./ViewerCircleHeader.svelte";
  import ViewerHeaderSkeleton from "./ViewerHeaderSkeleton.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import {
    ACTIVE_CIRCLE,
    DISCONNECTED_CIRCLE,
    LONG_NAME_CIRCLE,
    WORKSPACE_PEER_CIRCLE,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Circle header",
    component: ViewerCircleHeader,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Gradient banner"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("3 conversations")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Bring your team/ })).toBeNull();
  }}
>
  <ViewerStoryFrame><ViewerCircleHeader circle={ACTIVE_CIRCLE} /></ViewerStoryFrame>
</Story>

<Story asChild name="Shared with another workspace">
  <ViewerStoryFrame><ViewerCircleHeader circle={WORKSPACE_PEER_CIRCLE} /></ViewerStoryFrame>
</Story>

<Story asChild name="Archive">
  <ViewerStoryFrame><ViewerCircleHeader circle={DISCONNECTED_CIRCLE} /></ViewerStoryFrame>
</Story>

<Story asChild name="Long names on a phone" globals={PHONE_VIEWPORT}>
  <ViewerStoryFrame><ViewerCircleHeader circle={LONG_NAME_CIRCLE} /></ViewerStoryFrame>
</Story>

<Story asChild name="Loading">
  <ViewerStoryFrame><ViewerHeaderSkeleton /></ViewerStoryFrame>
</Story>
