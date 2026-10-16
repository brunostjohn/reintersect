<script module lang="ts">
  import type { ChatAnchorRow, ChatAuthor } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
  import {
    LABELS,
    LONG_STATUS_LABEL,
    LONG_TITLE,
  } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
  import ChatListMenu from "./ChatListMenu.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import { at, CHAT_STORY_NOW, reaction, STORY_ANCHOR, STORY_PEOPLE } from "./chatStoryFixtures";
  import PostAnchorRow from "./PostAnchorRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Chat/Conversation anchor",
    component: PostAnchorRow,
    parameters: { layout: "fullscreen" },
  });

  const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;

  const GITHUB: ChatAuthor = {
    actorId: "actor-app-github",
    name: "GitHub",
    shortName: "GitHub",
    isViewer: false,
    identity: {
      kind: "app",
      id: "actor-app-github",
      name: "GitHub",
      subtitle: null,
      avatarId: "actor-app-github",
      avatar: { kind: "toolkit", slug: "github" },
      streamId: "stream-github",
      streamName: "GitHub",
      appId: null,
      revoked: false,
      href: undefined,
    },
  };

  const APP_ANCHOR_ID = "webhook-retries";

  const APP_ANCHOR: ChatAnchorRow = {
    kind: "anchor",
    entryId: "entry-anchor-webhook-retries",
    createdAt: at(40),
    author: GITHUB,
    conversation: {
      ...LABELS.discussing,
      conversationId: APP_ANCHOR_ID,
      title: "#17 Webhook retries flood the feed",
      titleSource: "person",
      href: `#conversation-${APP_ANCHOR_ID}`,
    },
    opening: null,
    openingText:
      "ada commented: every retry posts a fresh event, so one flaky deploy hook turns into twelve rows. Can we collapse retries into the original event?",
    replyCount: 2,
    repliers: [ADA, KAI],
    lastReplyAt: at(12),
    reactions: [reaction({ emoji: "👀", by: [KAI, THEO] }), reaction({ emoji: "🔥", by: [MIRA] })],
  };

  const ANCHORS: ReadonlyArray<ChatAnchorRow> = [
    APP_ANCHOR,
    STORY_ANCHOR,
    {
      ...STORY_ANCHOR,
      entryId: "entry-anchor-quiet",
      conversation: { ...LABELS.quiet, href: "#conversation-offsite" },
      openingText:
        "Lisbon or Porto for the spring offsite? Flights from Dublin are about the same.",
      replyCount: 0,
      repliers: [],
      lastReplyAt: null,
    },
    {
      ...STORY_ANCHOR,
      entryId: "entry-anchor-long",
      conversation: LONG_TITLE,
      openingText:
        "Three people now. After the 1.42 update the desktop app opens in the wrong workspace and drops you into whichever circle was last open there, which is how Mira posted the Hexclave notes in our own circle.",
      replyCount: 1,
      repliers: STORY_ANCHOR.repliers.slice(0, 1),
      reactions: [reaction({ emoji: "😬", by: [ADA, THEO] })],
    },
    {
      ...STORY_ANCHOR,
      entryId: "entry-anchor-long-status",
      conversation: LONG_STATUS_LABEL,
      openingText:
        "Northwind's procurement team wants their lawyers to read the DPA before anyone signs.",
      replyCount: 0,
      repliers: [],
      lastReplyAt: null,
    },
  ];

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const appAnchor = (canvasElement: HTMLElement) =>
    waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-chat-anchor="${APP_ANCHOR_ID}"]`,
      );

      if (found === null) throw new Error("No app stream anchor yet");

      return found;
    });

  const toolbarOf = (row: HTMLElement) =>
    waitFor(() => {
      const found = row.querySelector<HTMLElement>("[data-chat-actions]");

      if (found === null) throw new Error("No action bar yet");

      return found;
    });

  const showsTheActionBar = async ({ canvasElement }: PlayContext) => {
    const row = await appAnchor(canvasElement);

    await userEvent.hover(row);

    const toolbar = await toolbarOf(row);

    await waitFor(() => expect(toolbar).not.toHaveClass("opacity-0"));
    await expect(
      within(toolbar).getByRole("button", {
        name: m.circle_chat_stream_action_open_conversation(),
      }),
    ).toBeVisible();
  };

  const opensTheMenu = async ({ canvasElement }: PlayContext) => {
    const row = await appAnchor(canvasElement);
    const card = row.querySelector<HTMLElement>("[data-chat-anchor-card]");

    if (card === null) throw new Error("Expected the anchor card");

    await userEvent.hover(row);

    const { left, top } = card.getBoundingClientRect();

    await fireEvent.contextMenu(card, { clientX: left + 48, clientY: top + 40 });
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("menuitem", {
        name: m.circle_chat_stream_action_open_conversation(),
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(row.querySelector("[data-chat-actions]")).not.toHaveClass("opacity-0"),
    );
  };

  const opensThePicker = async ({ canvasElement }: PlayContext) => {
    const row = await appAnchor(canvasElement);

    await userEvent.hover(row);

    const toolbar = await toolbarOf(row);

    await userEvent.click(
      await within(toolbar).findByRole("button", { name: m.common_actions_add_reaction() }),
    );
    await expect(await within(canvasElement.ownerDocument.body).findByRole("dialog")).toBeVisible();
  };
</script>

{#snippet anchors(theme: "dark" | "light")}
  <ChatStoryProvider {theme} width="main">
    <ChatListMenu>
      {#snippet children(menuProps)}
        <div {...menuProps} class="mx-auto flex w-full max-w-3xl flex-col gap-2 pt-4">
          {#each ANCHORS as row (row.entryId)}
            <PostAnchorRow {row} now={CHAT_STORY_NOW} />
          {/each}
        </div>
      {/snippet}
    </ChatListMenu>
  </ChatStoryProvider>
{/snippet}

<Story asChild name="Replies, no replies and a long title, dark">{@render anchors("dark")}</Story>

<Story asChild name="Replies, no replies and a long title, light">{@render anchors("light")}</Story>

<Story asChild name="Phone" globals={PHONE}>{@render anchors("dark")}</Story>

<Story asChild name="Phone, light" globals={PHONE}>{@render anchors("light")}</Story>

<Story asChild name="Hover shows the action bar" play={showsTheActionBar}>
  {@render anchors("dark")}
</Story>

<Story asChild name="Right-click opens the menu" play={opensTheMenu}>
  {@render anchors("dark")}
</Story>

<Story asChild name="Right-click opens the menu, light" play={opensTheMenu}>
  {@render anchors("light")}
</Story>

<Story asChild name="Reacting opens the picker" play={opensThePicker}>
  {@render anchors("dark")}
</Story>
