<script module lang="ts">
  import type { ViewerChatCardView } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import ViewerChatCard from "./ViewerChatCard.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const RUNNING: ViewerChatCardView = {
    kind: "run",
    title: "Check the staging lag graph",
    state: "running",
  };
  const DONE: ViewerChatCardView = { ...RUNNING, state: "succeeded" };
  const FAILED: ViewerChatCardView = { ...RUNNING, state: "failed" };
  const DECISION_DRAFT: ViewerChatCardView = {
    kind: "decision",
    title: "Ship the eviction fix in 0.25.1 behind a flag",
    state: null,
  };
  const UNTITLED_CHAT: ViewerChatCardView = { kind: "chat", title: null, state: null };
  const LONG_TITLE: ViewerChatCardView = {
    kind: "run",
    title:
      "Compare the lag graphs from both regions for the last seven nights and list every stall",
    state: "succeeded",
  };

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat card",
    component: ViewerChatCard,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet cards(list: ReadonlyArray<ViewerChatCardView>)}
  <ViewerStoryFrame>
    <div class="flex flex-col gap-1.5">
      {#each list as card, index (index)}
        <ViewerChatCard {card} />
      {/each}
    </div>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="Agent run states"
  play={async ({ canvasElement }) => {
    const cards = within(canvasElement).getAllByTestId("connect-viewer-chat-card");

    await expect(cards[0]).toHaveTextContent("Running");
    await expect(cards[1]).toHaveTextContent("Done");
    await expect(cards[2]).toHaveTextContent("Failed");
  }}
>
  {@render cards([RUNNING, DONE, FAILED])}
</Story>

<Story
  asChild
  name="Decision draft"
  play={async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("connect-viewer-chat-card");

    await expect(card).toHaveTextContent("Decision draft");
    await expect(card).toHaveTextContent(DECISION_DRAFT.title ?? "");
  }}
>
  {@render cards([DECISION_DRAFT])}
</Story>

<Story
  asChild
  name="Agent chat without a title"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("connect-viewer-chat-card")).toHaveTextContent(
      /^\s*Agent chat\s*$/,
    );
  }}
>
  {@render cards([UNTITLED_CHAT])}
</Story>

<Story
  asChild
  name="Long title on a phone"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const card = within(canvasElement).getByTestId("connect-viewer-chat-card");

    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    await expect(within(card).getByText("Done")).toBeVisible();
  }}
>
  {@render cards([LONG_TITLE])}
</Story>
