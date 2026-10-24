import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, PrismaService, testPostId } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { makeAgentBlockNode } from "@reintersect/tiptap/isomorphic";
import { at, createAllDbsLayer, seedConversation } from "@reintersect/zero/test";
import { Array, Effect, Match, Option } from "effect";
import { ensureAgentActor } from "./actor";
import { CircleAgentHandoff } from "./contextTypes";
import { handoffFromThread, loadCircleAgentHandoff } from "./handoffGate";
import { LONG_REPLY_MIN_SENTENCES } from "./longReply";
import { CIRCLE_AGENT_THREAD_REPLY_LIMIT } from "./transcript";

const TEST_TIMEOUT = { timeout: 60_000 };

const paragraphs = (...texts: ReadonlyArray<string>): JSONContent => ({
  type: "doc",
  content: Array.map(texts, (text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});

const LONG = paragraphs(
  Array.join(
    Array.makeBy(
      LONG_REPLY_MIN_SENTENCES,
      (index) => `Rollout check ${index + 1} passed on Friday.`,
    ),
    " ",
  ),
);

const SHORT = paragraphs("Theo owns it.");

const chatReply = (chatId: string) => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Let's keep going here." }] },
    makeAgentBlockNode({ kind: "chat", id: chatId }),
  ],
});

type Entry = "human" | "long" | "short" | { readonly chat: string };

const agentContent = (entry: Entry) =>
  Match.value(entry).pipe(
    Match.when("long", () => Option.some<JSONContent>(LONG)),
    Match.when("short", () => Option.some<JSONContent>(SHORT)),
    Match.when("human", () => Option.none<JSONContent>()),
    Match.orElse(({ chat }) => Option.some<JSONContent>(chatReply(chat))),
  );

const thread = (entries: ReadonlyArray<Entry>) => {
  const replies = Array.map(entries, (entry, index) => ({
    entry,
    id: `reply-${index}`,
    createdAt: new Date(Date.UTC(2026, 8, 29, 9, index)),
  }));

  return {
    replies,
    agentReplies: Array.filterMap(replies, ({ entry, id, createdAt }) =>
      Option.map(agentContent(entry), (content) => ({ id, createdAt, content })),
    ),
  };
};

const everyChatId = (entries: ReadonlyArray<Entry>) =>
  Array.filterMap(entries, (entry) =>
    Match.value(entry).pipe(
      Match.when({ chat: Match.string }, ({ chat }) => Option.some(chat)),
      Match.orElse(() => Option.none<string>()),
    ),
  );

const gate = (
  entries: ReadonlyArray<Entry>,
  requestIndex = entries.length - 1,
  liveChatIds = everyChatId(entries),
) =>
  handoffFromThread({
    ...thread(entries),
    requestReplyId: `reply-${requestIndex}`,
    liveChatIds,
  });

describe("handoffFromThread", () => {
  it("is ready when the last two long replies and the request are close together", () => {
    expect(gate(["human", "long", "human", "long", "human"])).toEqual(CircleAgentHandoff.Ready());
  });

  it("allows up to three other replies between each", () => {
    const entries: ReadonlyArray<Entry> = [
      "long",
      "human",
      "short",
      "human",
      "long",
      "human",
      "human",
      "human",
      "human",
    ];

    expect(gate(entries)).toEqual(CircleAgentHandoff.Ready());
  });

  it("is not ready when four replies separate the long replies", () => {
    const entries: ReadonlyArray<Entry> = [
      "long",
      "human",
      "human",
      "human",
      "human",
      "long",
      "human",
    ];

    expect(gate(entries)).toEqual(CircleAgentHandoff.None());
  });

  it("is not ready when four replies separate the newer long reply from the request", () => {
    const entries: ReadonlyArray<Entry> = [
      "long",
      "long",
      "human",
      "human",
      "human",
      "human",
      "human",
    ];

    expect(gate(entries)).toEqual(CircleAgentHandoff.None());
  });

  it("needs two long replies and ignores short ones", () => {
    expect(gate(["long", "short", "short", "human"])).toEqual(CircleAgentHandoff.None());
  });

  it("ignores long replies written after the request", () => {
    expect(gate(["long", "human", "long", "long"], 1)).toEqual(CircleAgentHandoff.None());
  });

  it("points at the first chat a moved thread started", () => {
    expect(gate(["human", { chat: "chat-1" }, "long", { chat: "chat-2" }, "human"])).toEqual(
      CircleAgentHandoff.Moved({ chatId: "chat-1" }),
    );
  });

  it("skips a chat that was deleted and reads the thread again", () => {
    const entries: ReadonlyArray<Entry> = [
      "human",
      { chat: "chat-1" },
      "long",
      "human",
      "long",
      { chat: "chat-2" },
      "human",
    ];

    expect(gate(entries, entries.length - 1, ["chat-2"])).toEqual(
      CircleAgentHandoff.Moved({ chatId: "chat-2" }),
    );
    expect(gate(entries, entries.length - 1, [])).toEqual(CircleAgentHandoff.Ready());
  });
});

const POST_ID = testPostId(0);

const THREAD_ROOT_ID = "handoff-root";

const REPLY_COUNT = CIRCLE_AGENT_THREAD_REPLY_LIMIT + 5;

const createReply = (id: string, content: unknown, minute: number, authorId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId: POST_ID,
        content: content as object,
        authorId,
        repliesToId: id === THREAD_ROOT_ID ? null : THREAD_ROOT_ID,
        createdAt: new Date(Date.UTC(2026, 8, 29, 9, minute)),
      },
    }),
  );

describe("loadCircleAgentHandoff", () => {
  it.effect(
    "finds a move made before the newest twenty replies",
    () =>
      Effect.gen(function* () {
        const chatId = yield* seedConversation({
          memberId: AUSTIN_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* ensureAgentActor;
        yield* createReply(THREAD_ROOT_ID, SHORT, 0, AUSTIN_MEMBER_ID);
        yield* createReply("handoff-moved", chatReply(chatId), 1, CIRCLE_AGENT_ACTOR_ID);
        yield* Effect.forEach(Array.range(2, REPLY_COUNT), (minute) =>
          createReply(`handoff-${minute}`, SHORT, minute, AUSTIN_MEMBER_ID),
        );

        const handoff = yield* loadCircleAgentHandoff({
          postId: POST_ID,
          threadRootId: THREAD_ROOT_ID,
          requestReplyId: `handoff-${REPLY_COUNT}`,
        });

        expect(handoff).toEqual(CircleAgentHandoff.Moved({ chatId }));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "treats a thread whose chat was deleted or never existed as not moved",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const deletedId = yield* seedConversation({
          memberId: AUSTIN_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* db.memberAgentConversation.update({
          where: { id: deletedId },
          data: { deletedAt: new Date() },
        });
        yield* ensureAgentActor;
        yield* createReply(THREAD_ROOT_ID, SHORT, 0, AUSTIN_MEMBER_ID);
        yield* createReply("handoff-deleted", chatReply(deletedId), 1, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-missing", chatReply("chat-missing"), 2, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-long-1", LONG, 3, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-long-2", LONG, 4, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-request", SHORT, 5, AUSTIN_MEMBER_ID);

        const handoff = yield* loadCircleAgentHandoff({
          postId: POST_ID,
          threadRootId: THREAD_ROOT_ID,
          requestReplyId: "handoff-request",
        });

        expect(handoff).toEqual(CircleAgentHandoff.Ready());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads long agent replies from their full content",
    () =>
      Effect.gen(function* () {
        yield* ensureAgentActor;
        yield* createReply(THREAD_ROOT_ID, SHORT, 0, AUSTIN_MEMBER_ID);
        yield* createReply("handoff-long-1", LONG, 1, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-human", SHORT, 2, AUSTIN_MEMBER_ID);
        yield* createReply("handoff-long-2", LONG, 3, CIRCLE_AGENT_ACTOR_ID);
        yield* createReply("handoff-request", SHORT, 4, AUSTIN_MEMBER_ID);

        const handoff = yield* loadCircleAgentHandoff({
          postId: POST_ID,
          threadRootId: THREAD_ROOT_ID,
          requestReplyId: "handoff-request",
        });

        expect(handoff).toEqual(CircleAgentHandoff.Ready());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
