import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { conversationTarget } from "./conversationTarget";
import { conversationRows } from "./messageView";

const { longConversation, conversation } = PUBLIC_CHAT_STORY_FIXTURES;

const PAGE =
  "https://shared.reintersect.com/conversation/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const longRows = conversationRows({
  postId: longConversation.payload.card.id,
  opening: null,
  items: longConversation.payload.items,
});

const targetFor = (suffix: string, rows = longRows) =>
  conversationTarget({ url: new URL(`${PAGE}${suffix}`), rows });

describe("conversationTarget", () => {
  it("centres a message named by its anchor, however far it is from either end", () => {
    expect(targetFor("#chat-message_long_640")).toEqual({
      key: "message_long_640",
      placement: "center",
    });
    expect(targetFor("#chat-message_long_999")).toEqual({
      key: "message_long_999",
      placement: "center",
    });
  });

  it("reads a message named in the query when there is no anchor, and prefers the anchor", () => {
    expect(targetFor("?message=message_long_500")).toEqual({
      key: "message_long_500",
      placement: "center",
    });
    expect(targetFor("?message=message_long_500#chat-message_long_20")).toEqual({
      key: "message_long_20",
      placement: "center",
    });
  });

  it("leaves the list at its start for no anchor, another kind of anchor or a message not on the page", () => {
    expect(targetFor("")).toBeNull();
    expect(targetFor("#decision")).toBeNull();
    expect(targetFor("#reply-message_long_3")).toBeNull();
    expect(targetFor("#chat-message_elsewhere")).toBeNull();
  });

  it("never targets a moment between messages", () => {
    const rows = conversationRows({
      postId: conversation.payload.card.id,
      opening: null,
      items: conversation.payload.items,
    });

    expect(targetFor("#chat-call_pricing", rows)).toBeNull();
    expect(targetFor("#chat-message_copy", rows)).toEqual({
      key: "message_copy",
      placement: "center",
    });
  });
});
