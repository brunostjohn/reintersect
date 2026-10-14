import { HashMap, Option } from "effect";
import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "$lib/publicLinks/publicChatStoryFixture";
import { chatMessageView, conversationEvents, conversationRows } from "./messageView";

const { conversation, conversationFromPost, message, messageReply } = PUBLIC_CHAT_STORY_FIXTURES;

const { card, items } = conversation.payload;

const messageItems = items.flatMap((item) => (item._tag === "message" ? [item] : []));

const viewOf = (id: string) =>
  chatMessageView(messageItems.find((item) => item.id === id) ?? message.payload.message);

describe("chatMessageView", () => {
  it("carries a message across field for field, with no link of its own", () => {
    const { payload } = message;

    expect(chatMessageView(payload.message)).toEqual({
      id: payload.message.id,
      author: payload.message.author,
      createdAt: payload.message.createdAt,
      editedAt: null,
      content: payload.message.content,
      fileIds: [],
      gif: false,
      replyTo: null,
      reactions: payload.message.reactions,
      cards: [],
      href: null,
    });
  });

  it("links a reply line only to a message that is on the page", () => {
    expect(viewOf("message_copy").replyTo).toMatchObject({
      kind: "message",
      messageId: "message_ship_day",
      href: "#chat-message_ship_day",
    });
    expect(viewOf("message_orphan").replyTo).toEqual({ kind: "unavailable" });
  });

  it("names only the author of a message the link doesn't share", () => {
    const { replyTo } = chatMessageView(messageReply.payload.message);

    expect(replyTo).toMatchObject({ kind: "offPage", author: { name: "Theo Park" } });
    expect(replyTo).not.toHaveProperty("snippet");
  });

  it("keeps the one line an agent card shows", () => {
    expect(viewOf("message_agent").cards).toEqual([
      { kind: "run", title: "Update the pricing table", state: "succeeded" },
    ]);
  });
});

describe("conversationRows", () => {
  it("turns every message into a row and every moment between into a placeholder row", () => {
    const rows = conversationRows({ postId: card.id, opening: null, items });

    expect(rows.map(({ kind }) => kind)).toEqual(
      items.map(({ _tag }) => (_tag === "message" ? "message" : "other")),
    );
    expect(rows.map(({ key }) => key)).toEqual(items.map(({ id }) => id));
    expect(rows.every((row) => (row.kind === "message" ? row.conversation === null : true))).toBe(
      true,
    );
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length);
  });

  it("puts what a person wrote to open the conversation first, under the conversation's id", () => {
    const { payload } = conversationFromPost;
    const [first, ...rest] = conversationRows({
      postId: payload.card.id,
      opening: payload.opening,
      items: payload.items,
    });

    expect(first).toMatchObject({
      kind: "message",
      key: payload.card.id,
      at: payload.opening.createdAt,
      message: { id: payload.card.id, author: payload.opening.author, replyTo: null, cards: [] },
    });
    expect(rest).toHaveLength(payload.items.length);
  });
});

describe("conversationEvents", () => {
  it("finds a call, a run and the Agreed moment by row key, and no message", () => {
    const events = conversationEvents(items);

    expect(HashMap.size(events)).toBe(items.length - messageItems.length);
    expect(Option.map(HashMap.get(events, "call_pricing"), ({ _tag }) => _tag)).toEqual(
      Option.some("call"),
    );
    expect(Option.map(HashMap.get(events, "agreed:post_pricing"), ({ _tag }) => _tag)).toEqual(
      Option.some("agreed"),
    );
    expect(HashMap.has(events, "message_copy")).toBe(false);
  });
});
