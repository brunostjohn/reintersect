import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { aiQueries } from "#queries/ai";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

interface SeedConversationOptions {
  memberId: string;
  lastMessageAt: Date;
  parentId?: string;
  deletedAt?: Date;
  ongoingStreamId?: string;
  hasError?: boolean;
}

const seedConversation = Effect.fn("test.seedConversation")(function* ({
  memberId,
  lastMessageAt,
  parentId,
  deletedAt,
  ongoingStreamId,
  hasError,
}: SeedConversationOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id,
      memberId,
      organizationId: REINTERSECT_ORG_ID,
      parentId,
      deletedAt,
      ongoingStreamId,
      hasError,
      title: `Conversation ${id}`,
      lastMessageAt,
    },
  });

  return id;
});

interface SeedAssistantEventOptions {
  conversationId: string;
  sortPath: string;
}

const seedAssistantEvent = Effect.fn("test.seedAssistantEvent")(function* ({
  conversationId,
  sortPath,
}: SeedAssistantEventOptions) {
  const db = yield* PrismaService;
  const messageId = createId();

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      message: { id: messageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: createId(), conversationId, sortPath, assistantMessageId: messageId },
  });

  return messageId;
});

const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 0, minutes));

describe("ai.conversations", () => {
  it.effect(
    "returns only the injected member's root conversations, newest activity first",
    () =>
      Effect.gen(function* () {
        const oldest = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const newest = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });
        const middle = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
        });
        const fabias = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(30),
        });
        yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(40),
          parentId: oldest,
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows.slice(0, 3).map(({ id }) => id)).toStrictEqual([newest, middle, oldest]);
        expect(rows.map(({ id }) => id)).not.toContain(fabias);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "pages backward from a cursor without repeating the cursor row",
    () =>
      Effect.gen(function* () {
        const first = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });
        const second = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
        });
        const third = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(10) });

        const page = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 1, start: null },
            ctx: brunoContext,
          }),
        );
        const nextPage = yield* runZQL(
          aiQueries.conversations.fn({
            args: {
              dir: "backward",
              limit: 2,
              start: { id: first, lastMessageAt: at(30).getTime() },
            },
            ctx: brunoContext,
          }),
        );

        expect(page.map(({ id }) => id)).toStrictEqual([first]);
        expect(nextPage.map(({ id }) => id)).toStrictEqual([second, third]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "exposes the injected member's read state on each row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        yield* db.memberAgentConversationRead.create({
          data: { conversationId, memberId: BRUNO_MEMBER_ID, lastReadAt: at(5) },
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows[0]?.readStates?.lastReadAt).toBe(at(5).getTime());
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversations filters", () => {
  it.effect(
    "returns only the member's running conversations for the running filter",
    () =>
      Effect.gen(function* () {
        const running = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          ongoingStreamId: "stream-1",
        });
        const failed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          hasError: true,
        });
        const idle = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });
        const foreignRunning = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(40),
          ongoingStreamId: "stream-2",
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "running", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(running);
        expect(ids).not.toContain(failed);
        expect(ids).not.toContain(idle);
        expect(ids).not.toContain(foreignRunning);
        expect(rows.every((row) => row.ongoingStreamId !== null)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns only the member's failed conversations for the failed filter",
    () =>
      Effect.gen(function* () {
        const failed = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          hasError: true,
        });
        const running = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          ongoingStreamId: "stream-1",
        });
        const idle = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(30) });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { filter: "failed", dir: "backward", limit: 100, start: null },
            ctx: brunoContext,
          }),
        );

        const ids = rows.map(({ id }) => id);
        expect(ids).toContain(failed);
        expect(ids).not.toContain(running);
        expect(ids).not.toContain(idle);
        expect(rows.every((row) => row.hasError)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversation", () => {
  it.effect(
    "resolves a root conversation for its owner and hides it from other members",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });

        const owned = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: conversationId }, ctx: brunoContext }),
        );
        const foreign = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: conversationId }, ctx: fabiaContext }),
        );

        expect(owned?.id).toBe(conversationId);
        expect(owned).toHaveProperty("readStates");
        expect(foreign).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "does not resolve a sub-conversation",
    () =>
      Effect.gen(function* () {
        const parentId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const childId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(10),
          parentId,
        });

        const child = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: childId }, ctx: brunoContext }),
        );

        expect(child).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "does not resolve a soft-deleted conversation",
    () =>
      Effect.gen(function* () {
        const deletedId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          deletedAt: at(5),
        });

        const deleted = yield* runZQL(
          aiQueries.conversation.fn({ args: { id: deletedId }, ctx: brunoContext }),
        );

        expect(deleted).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai soft deletion", () => {
  it.effect(
    "keeps soft-deleted conversations out of the list",
    () =>
      Effect.gen(function* () {
        const live = yield* seedConversation({ memberId: BRUNO_MEMBER_ID, lastMessageAt: at(10) });
        const deleted = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(20),
          deletedAt: at(25),
        });

        const rows = yield* runZQL(
          aiQueries.conversations.fn({
            args: { dir: "backward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );

        expect(rows[0]?.id).toBe(live);
        expect(rows.map(({ id }) => id)).not.toContain(deleted);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the events of a soft-deleted conversation from both event queries",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
          deletedAt: at(5),
        });
        const messageId = yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });

        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId, dir: "forward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );
        const single = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId, messageId },
            ctx: brunoContext,
          }),
        );

        expect(page).toStrictEqual([]);
        expect(single).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "still serves the events of a live conversation",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const messageId = yield* seedAssistantEvent({ conversationId, sortPath: "00000000000001" });

        const page = yield* runZQL(
          aiQueries.conversationEvents.fn({
            args: { conversationId, dir: "forward", limit: 10, start: null },
            ctx: brunoContext,
          }),
        );
        const single = yield* runZQL(
          aiQueries.conversationEventByMessageId.fn({
            args: { conversationId, messageId },
            ctx: brunoContext,
          }),
        );

        expect(page).toHaveLength(1);
        expect(single?.assistantMessageId).toBe(messageId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
