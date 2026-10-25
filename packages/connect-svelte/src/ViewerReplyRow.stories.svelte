<script module lang="ts">
  import type { ViewReplyRow, ViewResources } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerReplyRow from "./ViewerReplyRow.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { CALL_RESOURCES, CALL_THREAD, STORY_RECAP_PATH } from "./viewerCallFixtures";
  import {
    CONVERSATION,
    MARA_REPLY,
    MENTIONED_EVENT,
    NESTED_REPLIES,
    RESOLVED_EVENT,
  } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const ORPHAN_SUBREPLY = NESTED_REPLIES[2] ?? MARA_REPLY;

  const { Story } = defineMeta({
    title: "Connect/Viewer/Reply row",
    component: ViewerReplyRow,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet rows(
  list: ReadonlyArray<ViewReplyRow>,
  openStart: boolean,
  openEnd: boolean,
  resources: ViewResources = CONVERSATION.resources,
)}
  <ViewerStoryFrame {resources}>
    <div class="flex flex-col">
      {#each list as row, index (row.id)}
        <ViewerReplyRow
          {row}
          previous={index === 0 && openStart ? null : list[index - 1]}
          next={index === list.length - 1 && openEnd ? null : list[index + 1]}
          conversationTitle={CONVERSATION.title}
        />
      {/each}
    </div>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Thread with subreplies"
  play={async ({ canvasElement }) => {
    const blocks = within(canvasElement).getAllByTestId("connect-viewer-reply-block");
    await expect(blocks).toHaveLength(3);
    await expect(blocks[0]).toHaveClass("rounded-t-3xl");
    await expect(blocks[2]).toHaveClass("rounded-b-3xl");
    await expect(blocks[1]).not.toHaveClass("rounded-b-3xl");
  }}
>
  {@render rows(NESTED_REPLIES, false, false)}
</Story>

<Story
  asChild
  name="Thread cut by unloaded neighbours"
  play={async ({ canvasElement }) => {
    const blocks = within(canvasElement).getAllByTestId("connect-viewer-reply-block");
    await expect(blocks[0]).toHaveClass("rounded-t-3xl");
    await expect(blocks[2]).not.toHaveClass("rounded-b-3xl");
  }}
>
  {@render rows(NESTED_REPLIES, true, true)}
</Story>

<Story
  asChild
  name="Subreply at the start of the list"
  play={async ({ canvasElement }) => {
    const [block] = within(canvasElement).getAllByTestId("connect-viewer-reply-block");
    await expect(block).toHaveClass("rounded-t-3xl");
  }}
>
  {@render rows([ORPHAN_SUBREPLY, MARA_REPLY], false, false)}
</Story>

<Story
  asChild
  name="Decision and mention events"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId("connect-viewer-event")).toHaveLength(2);
    await expect(canvas.getByText("resolved this conversation")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "View decision" })).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Upgrade window for the 0.25 replicator" }),
    ).toBeVisible();
  }}
>
  {@render rows([MARA_REPLY, RESOLVED_EVENT, MENTIONED_EVENT], false, false)}
</Story>

<Story asChild name="Thread and events on a phone" globals={PHONE_VIEWPORT}>
  {@render rows([...NESTED_REPLIES, RESOLVED_EVENT, MENTIONED_EVENT], false, false)}
</Story>

<Story
  asChild
  name="Call events"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByTestId("connect-viewer-event")).toHaveLength(3);
    await expect(canvas.getByText("started a meeting")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Meeting ended" })).toHaveAttribute(
      "href",
      STORY_RECAP_PATH,
    );
    await expect(canvas.getByText("· 42 min · 5 people")).toBeVisible();
    await expect(canvas.getByText(/^moved the meeting to /)).toBeVisible();
  }}
>
  {@render rows(CALL_THREAD, false, false, CALL_RESOURCES)}
</Story>
