<script module lang="ts">
  import type { ViewCall } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerCallsBlock from "./ViewerCallsBlock.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import {
    CANCELLED_CALL,
    callResources,
    DETACHED_CALL,
    ENDED_CALL,
    ENDED_WITHOUT_SUMMARY_CALL,
    LIVE_CALL,
    LIVE_EMPTY_CALL,
    SCHEDULED_CALL,
    STORY_CALLS,
    STORY_JOIN_URL,
    STORY_RECAP_PATH,
  } from "./viewerCallFixtures";
  import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Calls",
    component: ViewerCallsBlock,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet block(calls: ReadonlyArray<ViewCall>)}
  <ViewerStoryFrame resources={callResources(calls)}>
    <ViewerCallsBlock callIds={calls.map(({ id }) => id)} />
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Scheduled"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("article", { name: "Scheduled meeting" })).toBeVisible();
    await expect(canvas.getByText(SCHEDULED_CALL.title ?? "")).toBeVisible();
    await expect(canvas.getByText(/· 45 min$/)).toBeVisible();
    await expect(canvas.getByRole("list", { name: "Who's coming" })).toHaveTextContent("Going 2");
    await expect(canvas.getByRole("link", { name: "Join" })).toHaveAttribute(
      "href",
      STORY_JOIN_URL,
    );
  }}
>
  {@render block([SCHEDULED_CALL])}
</Story>

<Story
  asChild
  name="Live with Join"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Live");
    await expect(canvas.getByText("3 in the meeting")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Join" })).toHaveAttribute(
      "href",
      STORY_JOIN_URL,
    );
  }}
>
  {@render block([LIVE_CALL])}
</Story>

<Story
  asChild
  name="Live with nobody in"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Nobody's in the meeting right now")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Join" })).toBeVisible();
  }}
>
  {@render block([LIVE_EMPTY_CALL])}
</Story>

<Story
  asChild
  name="Ended with summary"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("42 min · 5 people")).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 3 })).toHaveTextContent(
      ENDED_CALL.summary?.headline ?? "",
    );
    await expect(canvas.getByRole("link", { name: ENDED_CALL.title ?? "" })).toHaveAttribute(
      "href",
      STORY_RECAP_PATH,
    );
    await expect(canvas.getByRole("link", { name: "Read the summary" })).toHaveAttribute(
      "href",
      STORY_RECAP_PATH,
    );
    await expect(canvas.queryByRole("link", { name: "Join" })).toBeNull();
  }}
>
  {@render block([ENDED_CALL])}
</Story>

<Story
  asChild
  name="Ended without a summary"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Call")).toBeVisible();
    await expect(canvas.getByText("Under a minute · 5 people")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Read the summary" })).toBeNull();
  }}
>
  {@render block([ENDED_WITHOUT_SUMMARY_CALL])}
</Story>

<Story
  asChild
  name="Cancelled"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Cancelled")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Join" })).toBeNull();
    await expect(canvas.queryByRole("list", { name: "Who's coming" })).toBeNull();
  }}
>
  {@render block([CANCELLED_CALL])}
</Story>

<Story
  asChild
  name="No longer shared"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No longer shared")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Join" })).toBeNull();
  }}
>
  {@render block([DETACHED_CALL])}
</Story>

<Story
  asChild
  name="Every state"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 2 })).toHaveTextContent("Meetings (5)");
    await expect(canvas.getAllByTestId("connect-viewer-call")).toHaveLength(STORY_CALLS.length);
    await expect(canvasElement.querySelector(`#call-${LIVE_CALL.id}`)).toHaveAttribute(
      "data-call-state",
      "live",
    );
  }}
>
  {@render block(STORY_CALLS)}
</Story>

<Story asChild name="Every state on a phone" globals={PHONE_VIEWPORT}>
  {@render block(STORY_CALLS)}
</Story>

<Story
  asChild
  name="No calls"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-calls")).toBeNull();
  }}
>
  <ViewerStoryFrame resources={EMPTY_VIEWER_RESOURCES}>
    <ViewerCallsBlock callIds={[]} />
  </ViewerStoryFrame>
</Story>
