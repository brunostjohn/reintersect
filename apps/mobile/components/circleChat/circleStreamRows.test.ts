/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { CircleChatStreamRow } from "@reintersect/zero";
import type { ChatMessageRow } from "@/components/chat/model/types";
import type { StreamRowMemos } from "./circleStreamRows";
import { streamRow } from "@/components/chat/model/rows";
import { readStateOf, teamHeadOf } from "@/components/circlesAll/circleStateFixtures";
import {
  latchableUnreadRange,
  latestAgentMessageId,
  replyTargetOf,
  sameMarks,
  streamMarkItem,
  streamRowCache,
  streamRowKey,
  unreadRangeOf,
} from "./circleStreamRows";

jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "circle-agent" }));
jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);
jest.mock("@/components/chat/model/rows", () => ({
  streamRow: jest.fn((source: { readonly id: string }) => ({ kind: "call", entryId: source.id })),
  streamRowCards: jest.fn(
    (
      source: { readonly message?: { readonly postId?: string | null } },
      lookups: { readonly cardOf?: (postId: string) => unknown },
    ) => ({
      card: source.message?.postId == null ? undefined : lookups.cardOf?.(source.message.postId),
      related: undefined,
    }),
  ),
}));

const entry = (fields: Record<string, unknown>) =>
  ({
    id: "01A",
    kind: "message",
    createdAt: 1000,
    messageId: null,
    postId: null,
    ...fields,
  }) as unknown as CircleChatStreamRow;

describe("streamRowKey", () => {
  it("keys message rows by message id and other rows by entry id", () => {
    expect(streamRowKey(entry({ messageId: "message-1" }))).toBe("message-1");
    expect(streamRowKey(entry({ kind: "conversation" }))).toBe("01A");
  });
});

const NO_CARDS = new Map<string, { readonly createdAt: number }>();

describe("streamMarkItem", () => {
  it("treats a conversation entry as an anchor in its own conversation", () => {
    expect(
      streamMarkItem(entry({ id: "01B", kind: "conversation", postId: "post-1" }), NO_CARDS),
    ).toEqual({
      key: "01B",
      kind: "anchor",
      conversationId: "post-1",
      createdAt: 1000,
      startsConversation: false,
    });
  });

  it("marks the message that opened its conversation", () => {
    const cards = new Map([["post-1", { createdAt: 500 }]]);
    const opening = entry({
      messageId: "message-1",
      message: { postId: "post-1", createdAt: 500 },
    });
    const later = entry({ messageId: "message-2", message: { postId: "post-1", createdAt: 900 } });

    expect(streamMarkItem(opening, cards)).toMatchObject({
      key: "message-1",
      conversationId: "post-1",
      startsConversation: true,
    });
    expect(streamMarkItem(later, cards).startsConversation).toBe(false);
  });

  it("leaves the opening unmarked until its conversation's card is read", () => {
    const opening = entry({
      messageId: "message-1",
      message: { postId: "post-1", createdAt: 500 },
    });

    expect(streamMarkItem(opening, NO_CARDS).startsConversation).toBe(false);
  });

  it("files call entries under the call's conversation and leaves loose messages unfiled", () => {
    expect(
      streamMarkItem(entry({ kind: "call", call: { postId: "post-2" } }), NO_CARDS),
    ).toMatchObject({ kind: "call", conversationId: "post-2" });
    expect(
      streamMarkItem(entry({ messageId: "message-3", message: { postId: null } }), NO_CARDS),
    ).toMatchObject({ conversationId: null, startsConversation: false });
  });
});

const watermarks = (chatReadEntryId: string | null, latestStreamEntryId: string) => ({
  ...readStateOf({ chatReadEntryId }),
  team: teamHeadOf({ latestStreamEntryId }),
});

describe("unreadRangeOf", () => {
  it("has no range without a read marker or newer entries", () => {
    expect(unreadRangeOf(undefined)).toBeNull();
    expect(unreadRangeOf(watermarks(null, "01C"))).toBeNull();
    expect(unreadRangeOf(watermarks("01C", "01C"))).toBeNull();
  });

  it("spans from the read marker through the circle's latest entry", () => {
    expect(unreadRangeOf(watermarks("01A", "01C"))).toEqual({
      after: "01A",
      through: "01C",
    });
  });
});

describe("latchableUnreadRange", () => {
  const membership = watermarks("01A", "01C");

  it("latches from the cached membership row before the query settles", () => {
    expect(latchableUnreadRange({ membership, settled: false })).toEqual({
      after: "01A",
      through: "01C",
    });
    expect(
      latchableUnreadRange({
        membership: watermarks("01C", "01C"),
        settled: false,
      }),
    ).toBeNull();
  });

  it("stays undefined while no cached row holds its circle", () => {
    expect(latchableUnreadRange({ membership: undefined, settled: false })).toBeUndefined();
    expect(
      latchableUnreadRange({
        membership: { ...readStateOf({ chatReadEntryId: "01A" }), team: undefined },
        settled: false,
      }),
    ).toBeUndefined();
  });

  it("opens without a range once the query settles without a row", () => {
    expect(latchableUnreadRange({ membership: undefined, settled: true })).toBeNull();
    expect(latchableUnreadRange({ membership, settled: true })).toEqual({
      after: "01A",
      through: "01C",
    });
  });
});

describe("replyTargetOf", () => {
  it("builds the composer reply target from a message row", () => {
    const author = { actorId: "actor-1", name: "Ada Lovelace", shortName: "Ada" };
    const row = {
      messageId: "message-1",
      entryId: "01A",
      author,
      plainText: "Ship it",
      attachments: [{}, {}],
    } as unknown as ChatMessageRow;

    expect(replyTargetOf(row)).toEqual({
      kind: "message",
      messageId: "message-1",
      streamEntryId: "01A",
      author,
      snippet: "Ship it",
      attachmentCount: 2,
    });
  });
});

describe("latestAgentMessageId", () => {
  it("finds the newest message from the circle agent", () => {
    const rows = [
      entry({ id: "01A", message: { id: "agent-1", authorId: "circle-agent" } }),
      entry({ id: "01B", message: { id: "member-1", authorId: "member" } }),
      entry({ id: "01C", message: { id: "agent-2", authorId: "circle-agent" } }),
      entry({ id: "01D", kind: "call" }),
    ];

    expect(latestAgentMessageId(rows)).toBe("agent-2");
    expect(latestAgentMessageId(rows.slice(1, 2))).toBeNull();
  });
});

describe("streamRowCache", () => {
  const CONTEXT = { viewerId: "member-1", teamSlug: "product" };

  beforeEach(() => jest.mocked(streamRow).mockClear());

  it("maps each entry once and keeps unknown neighbours undefined", () => {
    const rows = streamRowCache({ context: CONTEXT, memos: new WeakMap() });
    const first = entry({ id: "01A" });

    expect(rows.rowOf(first)).toBe(rows.rowOf(first));
    expect(jest.mocked(streamRow)).toHaveBeenCalledTimes(1);
    expect(jest.mocked(streamRow)).toHaveBeenCalledWith(first, CONTEXT);
    expect(rows.neighbourOf(undefined)).toBeUndefined();
  });

  it("rebuilds only the rows whose conversation card changed", () => {
    const memos: StreamRowMemos = new WeakMap();
    const filed = entry({ id: "01A", messageId: "message-1", message: { postId: "post-1" } });
    const loose = entry({ id: "01B", messageId: "message-2", message: { postId: null } });
    const before = streamRowCache({
      context: { ...CONTEXT, cardOf: () => undefined },
      memos,
    });
    const filedRow = before.rowOf(filed);
    const looseRow = before.rowOf(loose);
    const after = streamRowCache({
      context: { ...CONTEXT, cardOf: () => ({ id: "post-1" }) as never },
      memos,
    });

    expect(after.rowOf(loose)).toBe(looseRow);
    expect(after.rowOf(filed)).not.toBe(filedRow);
    expect(jest.mocked(streamRow)).toHaveBeenCalledTimes(3);
  });
});

describe("sameMarks", () => {
  it("compares marks by key and value", () => {
    const marks = new Map([
      ["a", "label" as const],
      ["b", "none" as const],
    ]);

    expect(sameMarks(marks, new Map(marks))).toBe(true);
    expect(sameMarks(marks, new Map([["a", "label" as const]]))).toBe(false);
    expect(
      sameMarks(
        marks,
        new Map([
          ["a", "tag" as const],
          ["b", "none" as const],
        ]),
      ),
    ).toBe(false);
  });
});
