<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerDecision from "./ViewerDecision.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
  import { CONVERSATION, DECISION } from "./viewerStoryFixtures";

  const { Story } = defineMeta({
    title: "Connect/Viewer/Decision",
    component: ViewerDecision,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story
  asChild
  name="Decision document with owners"
  play={async ({ canvasElement }) => {
    const decision = within(canvasElement).getByRole("region", { name: "Decision" });
    await expect(decision).toBeVisible();
    await expect(within(decision).getByText(/We enable the flag on staging first/)).toBeVisible();
    await expect(within(decision).getByText("Owned by Mara Quinn, Aaron Boodman")).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={CONVERSATION.resources}>
    <ViewerDecision decision={DECISION} />
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Summary while the document is missing"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(DECISION.summary)).toBeVisible();
  }}
>
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerDecision decision={DECISION} />
  </ViewerStoryFrame>
</Story>

<Story asChild name="Title only">
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerDecision decision={{ ...DECISION, summary: "" }} />
  </ViewerStoryFrame>
</Story>
