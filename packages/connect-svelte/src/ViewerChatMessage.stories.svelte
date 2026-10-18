<script module lang="ts">
  import type { ViewChatMessage, ViewerChatCardView, ViewerChatMessageView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect, within } from "storybook/test";
  import ViewerChatMessage from "./ViewerChatMessage.svelte";
  import ViewerStoryFrame from "./ViewerStoryFrame.svelte";
  import { chatConversationView, chatMessageView } from "./viewerChat";
  import {
    AGENT_MESSAGE,
    APP_MESSAGE,
    CHAT_PHOTO_IDS,
    CHAT_RESOURCES,
    EDITED_MESSAGE,
    GIF_MESSAGE,
    OPENING_MESSAGE,
    OPENING_TEXT,
    ORPHAN_REPLY_MESSAGE,
    PHOTOS_MESSAGE,
    REPLY_MESSAGE,
    storyChatMessage,
  } from "./viewerChatStoryFixtures";
  import { AARON, MARA } from "./viewerStoryFixtures";

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const ALBUM_COUNTS = [1, 2, 4, 6];
  const CARDS: ReadonlyArray<ViewerChatCardView> = [
    { kind: "run", title: "Check the staging lag graph", state: "succeeded" },
    { kind: "decision", title: "Ship the eviction fix behind a flag", state: null },
    { kind: "chat", title: null, state: "running" },
  ];
  const EMPTY_MESSAGE = storyChatMessage({
    messageId: "message_empty",
    author: MARA,
    createdAt: "2026-09-27T15:00:00.000Z",
  });
  const LONG_MESSAGE = storyChatMessage({
    messageId: "message_long",
    author: MARA,
    createdAt: "2026-09-27T15:05:00.000Z",
    body: "Pinning the TTL to 30 minutes stopped the stall for now, but the replica still falls behind when the sweep overlaps a deploy, so we want the flag on staging before the next region goes out and a day of clean lag graphs after that.",
    conversation: OPENING_MESSAGE.conversation,
    reactions: REPLY_MESSAGE.reactions,
  });

  const OFF_PAGE_REPLY: ViewerChatMessageView = {
    ...chatMessageView(REPLY_MESSAGE),
    replyTo: { kind: "offPage", author: AARON },
  };
  const SHORT_QUOTE_REPLY: ViewerChatMessageView = {
    ...chatMessageView(REPLY_MESSAGE),
    replyTo: {
      kind: "message",
      messageId: OPENING_MESSAGE.messageId,
      author: AARON,
      snippet: "Yes.",
      attachmentCount: 0,
      href: null,
    },
  };

  const albumMessage = (count: number) =>
    storyChatMessage({
      messageId: `message_album_${count}`,
      author: MARA,
      createdAt: "2026-09-27T15:10:00.000Z",
      body: `${count} of the graphs.`,
      fileIds: Array.take(CHAT_PHOTO_IDS, count),
    });

  const { Story } = defineMeta({
    title: "Connect/Viewer/Chat message",
    component: ViewerChatMessage,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet row(message: ViewChatMessage, grouped = false, topic = false)}
  <ViewerChatMessage
    message={chatMessageView(message)}
    {grouped}
    conversation={topic && message.conversation !== null
      ? chatConversationView(message.conversation)
      : null}
  />
{/snippet}

{#snippet rows(messages: ReadonlyArray<ViewChatMessage>, topic = false)}
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <div class="-mx-2 flex flex-col">
      {#each messages as message (message.id)}
        {@render row(message, false, topic)}
      {/each}
    </div>
  </ViewerStoryFrame>
{/snippet}

<Story
  asChild
  name="A message"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Aaron Boodman")).toBeVisible();
    await expect(canvas.getByText(OPENING_TEXT)).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-chat-topic")).toBeNull();
    await expect(canvas.getByTestId("connect-viewer-content")).toHaveAttribute(
      "data-anchor-kind",
      "reply",
    );
    await expect(canvas.getByTestId("connect-viewer-content")).toHaveAttribute(
      "data-anchor-id",
      OPENING_MESSAGE.messageId,
    );
  }}
>
  {@render rows([OPENING_MESSAGE])}
</Story>

<Story
  asChild
  name="With its conversation"
  play={async ({ canvasElement }) => {
    const topic = within(canvasElement).getByTestId("connect-viewer-chat-topic");

    await expect(
      within(topic).getByRole("link", {
        name: "Open the conversation Cache stalls after the TTL sweep",
      }),
    ).toHaveAttribute("href", OPENING_MESSAGE.conversation?.viewerPath ?? "");
  }}
>
  {@render rows([OPENING_MESSAGE], true)}
</Story>

<Story
  asChild
  name="Grouped under the author above"
  play={async ({ canvasElement }) => {
    const rows = within(canvasElement).getAllByTestId("connect-viewer-chat-row");

    await expect(rows).toHaveLength(2);
    await expect(rows[0]).toHaveTextContent("Aaron Boodman");
    await expect(rows[1]).not.toHaveTextContent("Aaron Boodman");
  }}
>
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <div class="-mx-2 flex flex-col">
      {@render row(OPENING_MESSAGE)}
      {@render row(PHOTOS_MESSAGE, true)}
    </div>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="A reply"
  play={async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId("connect-viewer-chat-reply-line");

    await expect(
      within(line).getByRole("link", { name: /^Jump to Aaron Boodman's message/ }),
    ).toHaveAttribute("href", OPENING_MESSAGE.viewerPath);
    await expect(within(canvasElement).getByTestId("connect-viewer-chat-tray")).toBeVisible();
  }}
>
  {@render rows([REPLY_MESSAGE])}
</Story>

<Story
  asChild
  name="A reply to a message that isn't shared"
  play={async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId("connect-viewer-chat-reply-line");

    await expect(line).toHaveTextContent("The original message isn't available here.");
    await expect(within(line).queryByRole("link")).toBeNull();
  }}
>
  {@render rows([ORPHAN_REPLY_MESSAGE])}
</Story>

<Story
  asChild
  name="A reply to a message this page doesn't show"
  play={async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId("connect-viewer-chat-reply-line");
    const name = within(line).getByText("Aaron Boodman");

    await expect(line).toHaveTextContent(m.connect_viewer_chat_reply_off_page_prefix());
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    await expect(within(line).queryByRole("link")).toBeNull();
  }}
>
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <div class="-mx-2 flex flex-col">
      <ViewerChatMessage message={OFF_PAGE_REPLY} />
    </div>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="A reply with a short quote keeps the whole name"
  play={async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId("connect-viewer-chat-reply-line");
    const name = within(line).getByText("Aaron Boodman");

    await expect(line).toHaveTextContent("Yes.");
    await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
  }}
>
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <div class="-mx-2 flex flex-col">
      <ViewerChatMessage message={SHORT_QUOTE_REPLY} />
    </div>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Written by Reintersect"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Reintersect", { selector: "p" })).not.toHaveClass(
      "text-muted-foreground",
    );
    await expect(canvas.getByTestId("connect-viewer-content")).toHaveClass("text-base");
    await expect(canvas.getByTestId("connect-viewer-content")).not.toHaveClass(
      "text-muted-foreground",
    );
    for (const chip of canvas.getAllByTestId("connect-viewer-reaction")) {
      await expect(chip).toHaveClass("min-h-6");
    }
  }}
>
  {@render rows([{ ...AGENT_MESSAGE, reactions: REPLY_MESSAGE.reactions }])}
</Story>

<Story
  asChild
  name="From an app"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("App")).toBeVisible();
  }}
>
  {@render rows([APP_MESSAGE])}
</Story>

<Story
  asChild
  name="Edited"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("(edited)")).toBeVisible();
  }}
>
  {@render rows([EDITED_MESSAGE])}
</Story>

<Story
  asChild
  name="A GIF"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("connect-viewer-content").closest(".max-w-80")).not.toBeNull();
    await expect(canvas.queryByTestId("connect-viewer-chat-tray")).toBeNull();
  }}
>
  {@render rows([GIF_MESSAGE])}
</Story>

<Story
  asChild
  name="Photo albums"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const albums = canvas.getAllByTestId("connect-viewer-chat-album");

    await expect(albums.map((album) => album.dataset.album)).toEqual([
      "single",
      "pair",
      "quad",
      "quad",
    ]);
    await expect(canvas.getByText("+2")).toBeVisible();
    await expect(canvas.getAllByRole("link", { name: "Open lag-graph.png" })[0]).toHaveAttribute(
      "target",
      "_blank",
    );
  }}
>
  {@render rows(ALBUM_COUNTS.map(albumMessage))}
</Story>

<Story
  asChild
  name="Agent cards"
  play={async ({ canvasElement }) => {
    const cards = within(canvasElement).getAllByTestId("connect-viewer-chat-card");

    await expect(cards).toHaveLength(3);
    await expect(cards[0]).toHaveTextContent("Agent run");
    await expect(cards[0]).toHaveTextContent("Done");
    await expect(cards[2]).toHaveTextContent("Running");
  }}
>
  <ViewerStoryFrame resources={CHAT_RESOURCES}>
    <div class="-mx-2 flex flex-col">
      <ViewerChatMessage message={{ ...chatMessageView(AGENT_MESSAGE), cards: CARDS }} />
    </div>
  </ViewerStoryFrame>
</Story>

<Story
  asChild
  name="Nothing to show in the body"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("Mara Quinn")).toBeVisible();
    await expect(canvas.queryByTestId("connect-viewer-content")).toBeNull();
  }}
>
  {@render rows([EMPTY_MESSAGE])}
</Story>

<Story
  asChild
  name="Phone width"
  globals={PHONE_VIEWPORT}
  play={async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId("connect-viewer-chat-row");

    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    await expect(within(row).getByTestId("connect-viewer-chat-topic")).toBeVisible();
  }}
>
  {@render rows([LONG_MESSAGE], true)}
</Story>
