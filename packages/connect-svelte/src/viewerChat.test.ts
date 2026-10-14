import type { ViewChatPage, ViewChatRow, ViewerChatRowFacts } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  chatConversationTitle,
  chatConversationView,
  chatEndReached,
  chatMessageRowId,
  chatMessageView,
  chatRowFacts,
  chatRowId,
  chatRun,
  chatTargetKey,
  chatTargetMissing,
  chatTopicKeys,
  chatViewFacts,
  continuesChatGroup,
  hasChatBody,
  startsChatDay,
} from "./viewerChat";
import {
  CALL_ROW,
  CHAT_ROWS,
  chatRowView,
  GIF_CONTENT,
  OPENING_MESSAGE,
  ORPHAN_REPLY_MESSAGE,
  PHOTOS_MESSAGE,
  REPLY_MESSAGE,
  STALL_TOPIC,
  UPGRADE_ANCHOR,
  UPGRADE_MESSAGE,
} from "./viewerChatStoryFixtures";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";

const chatPage = (
  items: ReadonlyArray<ViewChatRow>,
  cursors: Pick<ViewChatPage, "previousCursor" | "nextCursor">,
): ViewChatPage => ({
  items: [...items],
  anchorId: null,
  resources: EMPTY_VIEWER_RESOURCES,
  ...cursors,
});

const facts = (overrides: Partial<ViewerChatRowFacts>): ViewerChatRowFacts => ({
  key: "row",
  at: "2026-09-26T09:12:00.000Z",
  authorId: "actor_aaron",
  replying: false,
  conversationId: null,
  ...overrides,
});

describe("chatRun", () => {
  it("flattens pages oldest first and proves both ends from the cursors", () => {
    const run = chatRun([
      chatPage([UPGRADE_ANCHOR, OPENING_MESSAGE], { previousCursor: null, nextCursor: "next" }),
      chatPage([PHOTOS_MESSAGE], { previousCursor: "previous", nextCursor: null }),
    ]);

    expect(run.rows.map(({ id }) => id)).toStrictEqual([
      UPGRADE_ANCHOR.id,
      OPENING_MESSAGE.id,
      PHOTOS_MESSAGE.id,
    ]);
    expect(run.provenStart).toBe(true);
    expect(run.provenEnd).toBe(true);
  });

  it("leaves the start open while older rows remain, as the newest window does", () => {
    const run = chatRun([
      chatPage([OPENING_MESSAGE], { previousCursor: "older", nextCursor: null }),
    ]);

    expect(run.provenStart).toBe(false);
    expect(run.provenEnd).toBe(true);
  });

  it("keeps one copy of a row two pages both carry", () => {
    const run = chatRun([
      chatPage([OPENING_MESSAGE, PHOTOS_MESSAGE], { previousCursor: null, nextCursor: "next" }),
      chatPage([PHOTOS_MESSAGE, REPLY_MESSAGE], { previousCursor: "previous", nextCursor: null }),
    ]);

    expect(run.rows).toHaveLength(3);
  });
});

describe("chat row ids", () => {
  it("gives a message row the id its permalink fragment names", () => {
    expect(chatMessageRowId("message_1")).toBe("chat-message_1");
    expect(chatRowId(OPENING_MESSAGE)).toBe(`chat-${OPENING_MESSAGE.messageId}`);
    expect(OPENING_MESSAGE.viewerPath.endsWith(`#${chatRowId(OPENING_MESSAGE)}`)).toBe(true);
  });

  it("keeps conversation and call rows out of the message namespace", () => {
    expect(chatRowId(UPGRADE_ANCHOR)).toBe(`entry-${UPGRADE_ANCHOR.id}`);
    expect(chatRowId(CALL_ROW)).toBe(`entry-${CALL_ROW.id}`);
  });
});

describe("chatTargetKey", () => {
  it("finds a row by its message id or by its stream entry id", () => {
    expect(chatTargetKey(CHAT_ROWS, OPENING_MESSAGE.messageId)).toStrictEqual(
      Option.some(OPENING_MESSAGE.id),
    );
    expect(chatTargetKey(CHAT_ROWS, CALL_ROW.id)).toStrictEqual(Option.some(CALL_ROW.id));
  });

  it("finds nothing for a message the window does not hold", () => {
    expect(chatTargetKey(CHAT_ROWS, "message_gone")).toStrictEqual(Option.none());
  });
});

describe("chatTargetMissing", () => {
  const pages = [chatPage(CHAT_ROWS, { previousCursor: null, nextCursor: null })];

  it("is false without a linked message and when the window holds it", () => {
    expect(chatTargetMissing(pages, null)).toBe(false);
    expect(chatTargetMissing(pages, OPENING_MESSAGE.messageId)).toBe(false);
  });

  it("is true when the newest window came back in place of the linked message", () => {
    expect(chatTargetMissing(pages, "message_gone")).toBe(true);
  });
});

describe("chatEndReached", () => {
  it("is true only once the last page has no next cursor", () => {
    expect(chatEndReached([chatPage([], { previousCursor: null, nextCursor: null })])).toBe(true);
    expect(chatEndReached([chatPage([], { previousCursor: null, nextCursor: "next" })])).toBe(
      false,
    );
    expect(chatEndReached([])).toBe(true);
  });
});

describe("chatMessageView", () => {
  it("maps a wire message onto the row view field for field", () => {
    const view = chatMessageView(REPLY_MESSAGE);

    expect(view).toMatchObject({
      id: REPLY_MESSAGE.messageId,
      author: REPLY_MESSAGE.author,
      createdAt: REPLY_MESSAGE.createdAt,
      editedAt: null,
      fileIds: ["chat_file_report"],
      gif: false,
      cards: [],
      href: REPLY_MESSAGE.viewerPath,
    });
    expect(view.replyTo).toStrictEqual({
      kind: "message",
      messageId: OPENING_MESSAGE.messageId,
      author: OPENING_MESSAGE.author,
      snippet: "Morning. The TTL sweep stalled the cache again overnight.",
      attachmentCount: 0,
      href: OPENING_MESSAGE.viewerPath,
    });
  });

  it("keeps a reply to a message that is not shared as unavailable", () => {
    expect(chatMessageView(ORPHAN_REPLY_MESSAGE).replyTo).toStrictEqual({ kind: "unavailable" });
  });

  it("links nothing when the backend sent no path", () => {
    const view = chatMessageView({
      ...REPLY_MESSAGE,
      viewerPath: "",
      replyTo: {
        kind: "message",
        messageId: OPENING_MESSAGE.messageId,
        viewerPath: "",
        author: OPENING_MESSAGE.author,
        snippet: "",
        attachmentCount: 2,
      },
    });

    expect(view.href).toBeNull();
    expect(view.replyTo).toMatchObject({ href: null, attachmentCount: 2 });
    expect(chatConversationView({ ...STALL_TOPIC, viewerPath: "" }).href).toBeNull();
  });
});

describe("chatConversationTitle", () => {
  it("names a conversation that has no title yet", () => {
    expect(chatConversationTitle("  ")).toBe(m.connect_viewer_untitled_conversation());
    expect(chatConversationTitle(STALL_TOPIC.title)).toBe(STALL_TOPIC.title);
  });
});

describe("startsChatDay", () => {
  const row = facts({ at: "2026-09-27T00:02:00.000Z" });

  it("opens a day at a proven start and next to a neighbour that is not loaded", () => {
    expect(startsChatDay({ row, previous: undefined, local: false })).toBe(true);
    expect(startsChatDay({ row, previous: null, local: false })).toBe(true);
  });

  it("opens a day only when the row above was sent on another day", () => {
    expect(
      startsChatDay({ row, previous: facts({ at: "2026-09-26T23:59:00.000Z" }), local: false }),
    ).toBe(true);
    expect(
      startsChatDay({ row, previous: facts({ at: "2026-09-27T00:01:00.000Z" }), local: false }),
    ).toBe(false);
  });
});

describe("continuesChatGroup", () => {
  const previous = facts({ at: "2026-09-26T09:12:00.000Z" });
  const group = (row: ViewerChatRowFacts, above = previous, topic = false) =>
    continuesChatGroup({ row, previous: above, local: false, topic });

  it("groups the same author's message within five minutes", () => {
    expect(group(facts({ at: "2026-09-26T09:17:00.000Z" }))).toBe(true);
    expect(group(facts({ at: "2026-09-26T09:17:01.000Z" }))).toBe(false);
  });

  it("starts a group for another author, a reply and a conversation chip", () => {
    expect(group(facts({ at: "2026-09-26T09:13:00.000Z", authorId: "actor_mara" }))).toBe(false);
    expect(group(facts({ at: "2026-09-26T09:13:00.000Z", replying: true }))).toBe(false);
    expect(group(facts({ at: "2026-09-26T09:13:00.000Z" }), previous, true)).toBe(false);
  });

  it("never groups a card row, or a message under a card row", () => {
    const card = facts({ authorId: null });

    expect(group(facts({ at: "2026-09-26T09:13:00.000Z", authorId: null }))).toBe(false);
    expect(group(facts({ at: "2026-09-26T09:13:00.000Z" }), card)).toBe(false);
  });

  it("never groups across a neighbour that is not loaded, or across midnight", () => {
    expect(
      continuesChatGroup({
        row: facts({ at: "2026-09-26T09:13:00.000Z" }),
        previous: null,
        local: false,
        topic: false,
      }),
    ).toBe(false);
    expect(
      group(facts({ at: "2026-09-27T00:01:00.000Z" }), facts({ at: "2026-09-26T23:59:00.000Z" })),
    ).toBe(false);
  });
});

describe("chatTopicKeys", () => {
  it("shows a conversation's chip where the stream switches to it, and only on messages", () => {
    const keys = chatTopicKeys(CHAT_ROWS.map(chatRowFacts));

    expect([...keys]).toStrictEqual([OPENING_MESSAGE.id, UPGRADE_MESSAGE.id]);
  });

  it("shows the chip again after another conversation interrupted", () => {
    const rows = [OPENING_MESSAGE, UPGRADE_MESSAGE, { ...PHOTOS_MESSAGE, id: "entry_back" }];

    expect([...chatTopicKeys(rows.map(chatRowFacts))]).toStrictEqual([
      OPENING_MESSAGE.id,
      UPGRADE_MESSAGE.id,
      "entry_back",
    ]);
  });

  it("reads the same facts from a frozen row", () => {
    expect(chatViewFacts(chatRowView(REPLY_MESSAGE))).toStrictEqual(chatRowFacts(REPLY_MESSAGE));
    expect(
      chatViewFacts({ kind: "other", key: "call", at: CALL_ROW.createdAt, conversationId: null }),
    ).toStrictEqual({ ...chatRowFacts(CALL_ROW), key: "call" });
  });
});

describe("hasChatBody", () => {
  it("is false for an empty document and for blank paragraphs", () => {
    expect(hasChatBody({ type: "doc", content: [] })).toBe(false);
    expect(hasChatBody({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
    expect(
      hasChatBody({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: "  " }] }],
      }),
    ).toBe(false);
    expect(hasChatBody(null)).toBe(false);
  });

  it("is true for text and for a block with no text of its own", () => {
    expect(hasChatBody(OPENING_MESSAGE.content)).toBe(true);
    expect(hasChatBody(GIF_CONTENT)).toBe(true);
  });
});
