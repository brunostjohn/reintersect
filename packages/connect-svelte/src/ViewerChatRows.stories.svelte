<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerChatRows from "./ViewerChatRows.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { CHAT_RESOURCES, FROZEN_ROWS, OPENING_MESSAGE } from "./viewerChatStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat rows",
    component: ViewerChatRows,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet frozen(topics: boolean)}
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <ViewerChatRows rows={FROZEN_ROWS} {topics} class="-mx-2">
      {#snippet other(row)}
        <p class="px-2 py-2 pl-[3.25rem] text-[13px] text-muted-foreground" data-other={row.key}>
          A call happened here.
        </p>
      {/snippet}
    </ViewerChatRows>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="A frozen conversation"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByTestId("connect-viewer-chat-row");

    await expect(canvas.getAllByTestId("connect-viewer-chat-day").length).toBeGreaterThanOrEqual(
      2,
    );
    await expect(rows).toHaveLength(6);
    await expect(rows[1]).not.toHaveTextContent("Aaron Boodman");
    await expect(canvas.getAllByTestId("connect-viewer-chat-topic")).toHaveLength(2);
    await expect(canvasElement.querySelector(`#chat-${OPENING_MESSAGE.messageId}`)).not.toBeNull();
    await expect(canvasElement.querySelector("[data-other='frozen_call']")).toBeVisible();
  }}
>
  {@render frozen(true)}
</Story>

<Story
  asChild
  name="Without conversation chips"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("connect-viewer-chat-topic")).toBeNull();
  }}
>
  {@render frozen(false)}
</Story>

<Story
  asChild
  name="No rows"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("connect-viewer-chat-rows")).toBeEmptyDOMElement();
  }}
>
  <ViewerStoryFrame><ViewerChatRows rows={[]} /></ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const list = within(canvasElement).getByTestId("connect-viewer-chat-rows");

    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  }}
>
  {@render frozen(true)}
</Story>
