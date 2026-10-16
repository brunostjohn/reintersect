import type { ChatAuthor, ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import { describe, expect, it } from "vitest";
import {
  CHAT_GROUP_WINDOW_MS,
  CHAT_RESUME_GAP_MS,
  chatRowKey,
  chatRowTime,
  continuesChatGroup,
  conversationMarks,
  formatChatDay,
  formatLastActivity,
  type StreamMarkItem,
  startsChatDay,
} from "./chatGrouping";

const NOON = new Date(2026, 9, 9, 12, 0).getTime();
const MINUTE = 60_000;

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

interface MessageOptions {
  readonly id: string;
  readonly by: string;
  readonly at: number;
  readonly replyTo?: boolean;
}

const message = ({ id, by, at, replyTo = false }: MessageOptions): ChatMessageRow => ({
  kind: "message",
  entryId: `entry-${id}`,
  messageId: id,
  createdAt: at,
  updatedAt: at,
  editedAt: null,
  author: author(by),
  content: null,
  sourceContent: { type: "doc", content: [] },
  plainText: id,
  isGif: false,
  replyTo: replyTo ? { kind: "unavailable", messageId: "gone" } : null,
  attachments: [],
  reactions: [],
  filing: { kind: "smallTalk" },
  conversation: null,
  proactive: null,
  hint: null,
  run: null,
});

const group = (row: ChatRow, previous: ChatRow | null | undefined) =>
  continuesChatGroup({ row, previous, mark: "none", firstUnread: false });

describe("chat row keys", () => {
  it("keys messages by message id so #chat- permalinks land on the row", () => {
    expect(chatRowKey(message({ id: "m1", by: "ada", at: NOON }))).toBe("m1");
  });
});

describe("author grouping", () => {
  const first = message({ id: "m1", by: "ada", at: NOON });

  it("continues the same author's group inside five minutes", () => {
    expect(group(message({ id: "m2", by: "ada", at: NOON + CHAT_GROUP_WINDOW_MS }), first)).toBe(
      true,
    );
  });

  it("starts a new group after five minutes or for another author", () => {
    expect(
      group(message({ id: "m2", by: "ada", at: NOON + CHAT_GROUP_WINDOW_MS + 1 }), first),
    ).toBe(false);
    expect(group(message({ id: "m2", by: "kai", at: NOON + MINUTE }), first)).toBe(false);
  });

  it("breaks the group on a reply line, a label line or the unread divider", () => {
    const next = message({ id: "m2", by: "ada", at: NOON + MINUTE });

    expect(group(message({ id: "m2", by: "ada", at: NOON + MINUTE, replyTo: true }), first)).toBe(
      false,
    );
    expect(
      continuesChatGroup({ row: next, previous: first, mark: "label", firstUnread: false }),
    ).toBe(false);
    expect(
      continuesChatGroup({ row: next, previous: first, mark: "none", firstUnread: true }),
    ).toBe(false);
  });

  it("gives the reply after a proactive note its own header", () => {
    const note: ChatRow = {
      ...first,
      proactive: {
        id: "proactive-1",
        case: "answerable",
        citationMessageIds: [],
        decision: null,
        related: null,
        dismissed: false,
        feedback: null,
      },
    };

    expect(group(message({ id: "m2", by: "ada", at: NOON + MINUTE }), note)).toBe(false);
  });

  it("keeps the app's name on an answer headed by who ran the command", () => {
    const answer: ChatRow = {
      ...message({ id: "m2", by: "ada", at: NOON + MINUTE }),
      invocation: {
        invocationId: "invocation-m2",
        kind: "Command",
        name: "deploy",
        installId: "install-deploys",
        optionsSummary: null,
        invoker: author("kai"),
        targetMessageId: null,
      },
    };

    expect(group(answer, first)).toBe(false);
    expect(group(answer, null)).toBe(false);
  });

  it("renders the smaller variant beside an unloaded neighbour and a header at the list start", () => {
    const next = message({ id: "m2", by: "ada", at: NOON + MINUTE });

    expect(group(next, null)).toBe(true);
    expect(group(next, undefined)).toBe(false);
  });

  it("breaks the group across midnight", () => {
    const late = message({ id: "m1", by: "ada", at: new Date(2026, 9, 9, 23, 59).getTime() });
    const early = message({ id: "m2", by: "ada", at: new Date(2026, 9, 10, 0, 1).getTime() });

    expect(group(early, late)).toBe(false);
    expect(startsChatDay({ row: early, previous: late })).toBe(true);
  });
});

describe("messages moved in from a DM", () => {
  const DAY = 86_400_000;
  const MOVED_AT = NOON;
  const said = new Date(2026, 9, 7, 14, 0).getTime();

  const moved = (id: string, by: string, saidAt: number, order: number): ChatMessageRow => ({
    ...message({ id, by, at: MOVED_AT + order }),
    saidAt,
  });

  const before = message({ id: "before", by: "ada", at: MOVED_AT - MINUTE });
  const first = moved("m1", "ada", said, 0);
  const second = moved("m2", "ada", said + MINUTE, 1);
  const third = moved("m3", "kai", said + 2 * MINUTE, 2);
  const nextDay = moved("m4", "kai", said + DAY, 3);
  const after = message({ id: "after", by: "kai", at: MOVED_AT + MINUTE });

  it("shows the time a message was said, and the arrival time for everything else", () => {
    expect(chatRowTime(first)).toBe(said);
    expect(chatRowTime(before)).toBe(MOVED_AT - MINUTE);
    expect(chatRowTime({ ...before, saidAt: null })).toBe(MOVED_AT - MINUTE);
  });

  it("groups the same author inside the block by when it was said", () => {
    expect(group(second, first)).toBe(true);
    expect(group(third, second)).toBe(false);
    expect(group(moved("late", "ada", said + CHAT_GROUP_WINDOW_MS + 1, 1), first)).toBe(false);
  });

  it("puts the block under its original days, and the next arrival back under today", () => {
    expect(startsChatDay({ row: first, previous: before })).toBe(true);
    expect(startsChatDay({ row: second, previous: first })).toBe(false);
    expect(startsChatDay({ row: nextDay, previous: third })).toBe(true);
    expect(startsChatDay({ row: after, previous: nextDay })).toBe(true);
  });

  it("never merges the block with a message that arrived just before or after", () => {
    const saidJustNow = moved("m5", "ada", MOVED_AT - MINUTE + 1, 0);
    const arrivedNext = message({ id: "next", by: "ada", at: MOVED_AT + 2 });

    expect(group(saidJustNow, before)).toBe(false);
    expect(group(arrivedNext, saidJustNow)).toBe(false);
    expect(startsChatDay({ row: saidJustNow, previous: before })).toBe(false);
  });

  it("still groups ordinary neighbours by their arrival time", () => {
    expect(group(message({ id: "b2", by: "ada", at: MOVED_AT }), before)).toBe(true);
  });
});

describe("last activity", () => {
  it("shows a 12-hour time today and a short date before, like the rows", () => {
    expect(formatLastActivity({ at: new Date(2026, 9, 9, 13, 55).getTime(), now: NOON })).toMatch(
      /^1:55\sPM$/u,
    );
    expect(formatLastActivity({ at: new Date(2026, 9, 2, 9).getTime(), now: NOON })).toBe("Oct 2");
  });
});

describe("day separators", () => {
  it("shows a day at the list start but not beside an unloaded neighbour", () => {
    const row = message({ id: "m1", by: "ada", at: NOON });

    expect(startsChatDay({ row, previous: undefined })).toBe(true);
    expect(startsChatDay({ row, previous: null })).toBe(false);
  });

  it("names today and yesterday and spells out older days", () => {
    expect(formatChatDay({ at: NOON - 2 * 60 * MINUTE, now: NOON })).toBe("Today");
    expect(formatChatDay({ at: NOON - 24 * 60 * MINUTE, now: NOON })).toBe("Yesterday");
    expect(
      formatChatDay({ at: new Date(2026, 9, 5, 9).getTime(), now: NOON, locale: "en-US" }),
    ).toBe("Monday, October 5");
    expect(
      formatChatDay({ at: new Date(2025, 0, 2, 9).getTime(), now: NOON, locale: "en-US" }),
    ).toBe("Thursday, January 2, 2025");
  });
});

interface ItemOptions {
  readonly key: string;
  readonly conversationId: string | null;
  readonly at?: number;
  readonly starts?: boolean;
  readonly kind?: StreamMarkItem["kind"];
}

const item = ({
  key,
  conversationId,
  at = NOON,
  starts = false,
  kind = "message",
}: ItemOptions) => ({
  key,
  kind,
  conversationId,
  createdAt: at,
  startsConversation: starts,
});

const marks = (items: ReadonlyArray<StreamMarkItem>, provenStart = true) =>
  Object.fromEntries(conversationMarks({ items, provenStart }));

describe("conversation marks", () => {
  it("labels a conversation's first message and tags later switches", () => {
    expect(
      marks([
        item({ key: "m1", conversationId: "hero", starts: true }),
        item({ key: "m2", conversationId: "price", starts: true }),
        item({ key: "m3", conversationId: "hero" }),
        item({ key: "m4", conversationId: "hero" }),
      ]),
    ).toStrictEqual({ m1: "label", m2: "label", m3: "tag", m4: "none" });
  });

  it("compares against the previous filed row, skipping unfiled messages", () => {
    expect(
      marks([
        item({ key: "m1", conversationId: "hero", starts: true }),
        item({ key: "m2", conversationId: null }),
        item({ key: "m3", conversationId: "hero" }),
        item({ key: "m4", conversationId: "price" }),
      ]),
    ).toStrictEqual({ m1: "label", m2: "none", m3: "none", m4: "tag" });
  });

  it("labels a conversation again when it resumes after a long gap", () => {
    expect(
      marks([
        item({ key: "m1", conversationId: "hero", starts: true }),
        item({ key: "m2", conversationId: "hero", at: NOON + CHAT_RESUME_GAP_MS }),
      ]),
    ).toStrictEqual({ m1: "label", m2: "label" });
  });

  it("does not tag the first filed row of an unproven run", () => {
    expect(
      marks(
        [item({ key: "m1", conversationId: "hero" }), item({ key: "m2", conversationId: "price" })],
        false,
      ),
    ).toStrictEqual({ m1: "none", m2: "tag" });
  });

  it("lets an anchor continue its conversation without marking the anchor row", () => {
    expect(
      marks([
        item({ key: "a1", conversationId: "launch", kind: "anchor" }),
        item({ key: "m1", conversationId: "launch" }),
        item({ key: "m2", conversationId: "hero", starts: true }),
      ]),
    ).toStrictEqual({ a1: "none", m1: "none", m2: "label" });
  });
});
