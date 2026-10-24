/// <reference types="jest" />

import type { JSONContent } from "@tiptap/core";
import type { ReactionGroup } from "@/components/reactions/reactionActors";
import type {
  ChatAnchorRow,
  ChatAuthor,
  ChatMessageRow,
  ChatSystemRow,
  ConversationLabel,
} from "./types";
import { photoItem } from "@/components/chat/tray/trayFixtures";
import { chatMessageSize, chatRowSize } from "./chatRowSize";
import { CHAT_ROW_ESTIMATE, CHAT_SIZE } from "./chatSize";

const NOON = new Date(2026, 9, 9, 12, 0).getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;
const PHONE = 390;
const LINE = CHAT_SIZE.bodyLine;
const CARD_GAP = 12;

const author = (id: string): ChatAuthor => ({
  actorId: id,
  name: id,
  shortName: id,
  isViewer: false,
  identity: {
    kind: "member",
    id,
    name: id,
    subtitle: null,
    avatarId: id,
    user: null,
    href: `/people/${id}`,
  },
});

const DISCUSSING: ConversationLabel = {
  conversationId: "post-status-page",
  title: "Status page vendor",
  titleSource: "machine",
  status: {
    phase: "discussing",
    engaged: true,
    circleStatusId: null,
    label: null,
    icon: null,
    waitingOn: [],
    waitingOnRoom: false,
    setBy: { kind: "machine", cause: null },
    why: null,
    changedAt: NOON,
  },
  href: "/circles/launch/conversation/post-status-page",
};

const paragraph = (...parts: ReadonlyArray<string | "\n">): JSONContent => ({
  type: "paragraph",
  content: parts.map((part) =>
    part === "\n" ? { type: "hardBreak" } : { type: "text", text: part },
  ),
});

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

interface MessageOptions {
  readonly id: string;
  readonly by: string;
  readonly at: number;
  readonly content?: JSONContent | null;
}

const message = ({ id, by, at, content = doc(paragraph(id)) }: MessageOptions): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${id}`,
  messageId: id,
  createdAt: at,
  updatedAt: at,
  editedAt: null,
  author: author(by),
  content,
  sourceContent: content ?? doc(),
  plainText: id,
  isGif: false,
  replyTo: null,
  attachments: [],
  reactions: [],
  filing: { kind: "smallTalk" },
  conversation: null,
  proactive: null,
  hint: null,
  run: null,
});

const REACTION = { emoji: "👍", actors: [] } as unknown as ReactionGroup;

const base = { previous: null, firstUnread: false, width: PHONE } as const;

describe("message rows", () => {
  it("prices a new author's one-line message and a follow-up in the same group", () => {
    const before = message({ id: "z", by: "theo", at: NOON - MINUTE });
    const first = message({ id: "a", by: "ada", at: NOON });
    const second = message({ id: "b", by: "ada", at: NOON + MINUTE });

    expect(chatRowSize({ ...base, row: first, previous: before })).toBe(CHAT_ROW_ESTIMATE);
    expect(chatRowSize({ ...base, row: second, previous: first })).toBe(
      CHAT_SIZE.surfaceGrouped + LINE,
    );
  });

  it("wraps long text across the content width", () => {
    const row = message({ id: "a", by: "ada", at: NOON, content: doc(paragraph("x".repeat(100))) });

    expect(chatRowSize({ ...base, row })).toBe(CHAT_SIZE.surfaceGrouped + 3 * LINE);
    expect(chatRowSize({ ...base, row, width: 900 })).toBe(CHAT_SIZE.surfaceGrouped + LINE);
  });

  it("counts paragraphs and hard breaks as their own lines", () => {
    const paragraphs = message({
      id: "a",
      by: "ada",
      at: NOON,
      content: doc(paragraph("hi"), paragraph("there")),
    });
    const breaks = message({
      id: "b",
      by: "ada",
      at: NOON,
      content: doc(paragraph("hi", "\n", "there")),
    });

    expect(chatRowSize({ ...base, row: paragraphs })).toBe(
      CHAT_SIZE.surfaceGrouped + 2 * LINE + 12,
    );
    expect(chatRowSize({ ...base, row: breaks })).toBe(CHAT_SIZE.surfaceGrouped + 2 * LINE);
  });

  it("keeps the avatar's height for a header-only message without a body", () => {
    const row = message({ id: "a", by: "ada", at: NOON, content: null });

    expect(chatRowSize({ ...base, previous: undefined, row })).toBe(
      CHAT_SIZE.divider + CHAT_SIZE.surface + CHAT_SIZE.avatar,
    );
  });

  it("adds the reply line, reactions, the edited label, a day divider and the unread divider", () => {
    const yesterday = message({ id: "a", by: "ada", at: NOON - DAY });
    const row: ChatMessageRow = {
      ...message({ id: "b", by: "theo", at: NOON }),
      replyTo: { kind: "unavailable", messageId: "gone" },
      reactions: [REACTION],
      editedAt: NOON,
    };

    expect(chatRowSize({ ...base, row, previous: yesterday, firstUnread: true })).toBe(
      2 * CHAT_SIZE.divider +
        CHAT_ROW_ESTIMATE +
        CHAT_SIZE.replyLine +
        CHAT_SIZE.reactionRow +
        CHAT_SIZE.edited,
    );
  });

  it("wraps many reactions onto more rows", () => {
    const row: ChatMessageRow = {
      ...message({ id: "a", by: "ada", at: NOON }),
      reactions: Array.from({ length: 9 }, () => REACTION),
    };

    expect(chatRowSize({ ...base, row })).toBe(
      CHAT_SIZE.surfaceGrouped + LINE + CHAT_SIZE.reactionRow + CHAT_SIZE.reactionWrap,
    );
  });

  it("adds a promise chip or reminder, and a visible reply hint", () => {
    const row = message({ id: "a", by: "ada", at: NOON });
    const hinted: ChatMessageRow = {
      ...row,
      hint: { id: "hint-a", answer: "Four hours.", citations: [] },
    };
    const hintHeight = CHAT_SIZE.slotGap + CHAT_SIZE.smallLine + CHAT_SIZE.hintChrome;

    expect(chatRowSize({ ...base, row, extras: true })).toBe(
      CHAT_SIZE.surfaceGrouped + LINE + CHAT_SIZE.slotGap + CHAT_SIZE.extras,
    );
    expect(chatRowSize({ ...base, row: hinted })).toBe(
      CHAT_SIZE.surfaceGrouped + LINE + hintHeight,
    );
    expect(chatRowSize({ ...base, row: hinted, hint: false })).toBe(
      CHAT_SIZE.surfaceGrouped + LINE,
    );
  });

  it("adds the attachment tray under the text", () => {
    const row: ChatMessageRow = {
      ...message({ id: "a", by: "ada", at: NOON }),
      attachments: [photoItem("p1")],
    };

    expect(chatRowSize({ ...base, row })).toBeCloseTo(
      CHAT_SIZE.surfaceGrouped + LINE + CHAT_SIZE.trayGap + 235.5,
    );
  });

  it("sizes a GIF by its aspect ratio inside the GIF width", () => {
    const gif = doc({ type: "image", attrs: { src: "https://gif", width: 480, height: 270 } });
    const row: ChatMessageRow = {
      ...message({ id: "a", by: "ada", at: NOON, content: gif }),
      isGif: true,
    };

    expect(chatRowSize({ ...base, row })).toBeCloseTo(
      CHAT_SIZE.surfaceGrouped + 176.625 + 2 * CHAT_SIZE.imageMargin,
    );
    expect(chatRowSize({ ...base, row, width: 900 })).toBeCloseTo(
      CHAT_SIZE.surfaceGrouped + 180 + 2 * CHAT_SIZE.imageMargin,
    );
  });

  it("prices a moved message's day from when it was said", () => {
    const before = message({ id: "a", by: "ada", at: NOON });
    const moved: ChatMessageRow = {
      ...message({ id: "b", by: "ada", at: NOON + 1 }),
      saidAt: NOON - 2 * DAY,
    };

    expect(chatRowSize({ ...base, row: moved, previous: before })).toBe(
      CHAT_SIZE.divider + CHAT_ROW_ESTIMATE,
    );
  });

  it("sizes a proactive annotation by its text", () => {
    const row: ChatMessageRow = {
      ...message({ id: "a", by: "agent", at: NOON }),
      proactive: {
        id: "p1",
        case: "decision",
        citationMessageIds: [],
        decision: null,
        related: null,
        dismissed: false,
        feedback: null,
      } as unknown as ChatMessageRow["proactive"],
    };

    expect(chatRowSize({ ...base, row })).toBe(CHAT_SIZE.proactive);
  });

  it("sizes a proactive annotation that holds a card or table by its body", () => {
    const proactive = {
      id: "p2",
      case: "who_knows",
      citationMessageIds: [],
      decision: null,
      related: null,
      dismissed: false,
      feedback: null,
    } as const;
    const plain = {
      ...message({ id: "a", by: "agent", at: NOON }),
      proactive,
    } satisfies ChatMessageRow;
    const carded = {
      ...message({
        id: "b",
        by: "agent",
        at: NOON,
        content: doc(paragraph("Ada covered this on Tuesday."), { type: "referenceBlock" }),
      }),
      proactive,
    } satisfies ChatMessageRow;

    expect(chatRowSize({ ...base, row: plain })).toBe(CHAT_SIZE.proactive);
    expect(chatRowSize({ ...base, row: carded })).toBe(
      CHAT_SIZE.proactive - CHAT_SIZE.smallLine + LINE + CARD_GAP + CHAT_SIZE.card,
    );
  });
});

describe("other rows", () => {
  const system = (event: ChatSystemRow["event"]): ChatSystemRow => ({
    kind: "system",
    entryId: "s1",
    messageId: "s1",
    createdAt: NOON,
    author: author("ada"),
    event,
    conversation: null,
  });

  it("prices move links, move requests and unsupported system rows", () => {
    expect(
      chatRowSize({
        ...base,
        row: system({
          kind: "moveLink",
          moveRequestId: "move-1",
          teamId: "team-1",
          postId: "post-1",
          messageCount: 3,
        }),
      }),
    ).toBe(CHAT_SIZE.moveLink);
    expect(
      chatRowSize({
        ...base,
        row: system({
          kind: "moveRequest",
          moveRequestId: "move-1",
          teamId: "team-1",
          messageCount: 3,
          counterpart: author("kai"),
        }),
      }),
    ).toBe(CHAT_SIZE.callFrame);
    expect(
      chatRowSize({ ...base, row: system({ kind: "unsupported", messageKind: "message" }) }),
    ).toBe(CHAT_SIZE.unsupported);
  });

  it("adds the reactions line to a conversation anchor that has reactions", () => {
    const anchor = (reactions: ReadonlyArray<ReactionGroup>): ChatAnchorRow => ({
      kind: "anchor",
      entryId: "anchor-1",
      createdAt: NOON,
      author: author("github"),
      conversation: DISCUSSING,
      opening: null,
      openingText: "",
      replyCount: 0,
      repliers: [],
      lastReplyAt: null,
      reactions,
    });

    expect(chatRowSize({ ...base, row: anchor([]) })).toBe(CHAT_SIZE.anchor);
    expect(chatRowSize({ ...base, row: anchor([REACTION]) })).toBe(
      CHAT_SIZE.anchor + CHAT_SIZE.reactionRow,
    );
  });
});

describe("chatMessageSize", () => {
  const sized = (content: JSONContent, grouped = true) =>
    chatMessageSize({
      row: message({ id: "a", by: "ada", at: NOON, content }),
      grouped,
      width: PHONE,
    });

  it("prices the same body with and without the author header", () => {
    const content = doc(paragraph("x".repeat(100)));

    expect(sized(content)).toBe(CHAT_SIZE.surfaceGrouped + 3 * LINE);
    expect(sized(content, false)).toBe(CHAT_SIZE.surface + CHAT_SIZE.header + 3 * LINE);
  });

  it("lays lists and code out with their gaps", () => {
    const list = {
      type: "bulletList",
      content: [
        { type: "listItem", content: [paragraph("one")] },
        { type: "listItem", content: [paragraph("two")] },
      ],
    };
    const code = { type: "codeBlock", content: [{ type: "text", text: "a\nb\nc" }] };

    expect(sized(doc(paragraph("intro"), list))).toBe(
      CHAT_SIZE.surfaceGrouped + LINE + 16 + 2 * LINE + 6,
    );
    expect(sized(doc(code))).toBe(
      CHAT_SIZE.surfaceGrouped + 3 * CHAT_SIZE.codeLine + CHAT_SIZE.codePadding,
    );
  });

  it("keeps a nested list tight inside its list item, like the renderer", () => {
    const nested = {
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("child")] }],
    };
    const list = {
      type: "bulletList",
      content: [{ type: "listItem", content: [paragraph("parent"), nested] }],
    };

    expect(sized(doc(list))).toBe(CHAT_SIZE.surfaceGrouped + 2 * LINE + 8);
  });
});
