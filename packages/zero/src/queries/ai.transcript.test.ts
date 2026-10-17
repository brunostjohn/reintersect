import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { PaginationDir } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import {
  transcriptChildId,
  transcriptItemId,
  transcriptRows,
} from "@reintersect/database/agentTranscript";
import { toPrismaSegmentCreate } from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, Effect, Option } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  queryJoins,
  runZQL,
  seedConversation,
  validParagraphContent,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";
import { AGENT_CONVERSATION_MESSAGES_LIMIT } from "#queries/index";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const LONG_TURN = parts(
  { type: "step-start", startedAt: 1000 },
  ...Array.makeBy(11, (index) => ({
    type: "reasoning",
    state: "done",
    text: `**Thinking ${index + 1}**`,
  })),
  { type: "text", state: "done", text: "Planned it." },
  { type: "step-start", startedAt: 4000 },
  { type: "tool-SearchConnectorTools", state: "input-streaming", toolCallId: "search-1" },
  { type: "text", state: "done", text: "Found it." },
);

const SHORT_TURN = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "text", state: "done", text: "Straight to the answer." },
);

interface SeedRootOptions {
  conversationId: string;
  minute: number;
}

const rootSortPath = (id: string, minute: number) => deterministicUlid(at(minute).getTime(), id);

const seedUserEvent = Effect.fn("test.seedUserEvent")(function* ({
  conversationId,
  minute,
}: SeedRootOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const userMessageId = createId();

  yield* db.memberAgentConversationUserMessage.create({
    data: {
      id: userMessageId,
      conversationId,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id, conversationId, sortPath: rootSortPath(id, minute), userMessageId },
  });

  return { id, userMessageId };
});

interface SeedSystemEventOptions extends SeedRootOptions {
  kind: string;
  data: Record<string, unknown>;
}

const seedSystemEvent = Effect.fn("test.seedSystemEvent")(function* ({
  conversationId,
  minute,
  kind,
  data,
}: SeedSystemEventOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const systemEventId = createId();

  yield* db.memberAgentConversationSystemEvent.create({
    data: { id: systemEventId, conversationId, kind, data: data as never },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id, conversationId, sortPath: rootSortPath(id, minute), systemEventId },
  });

  return id;
});

interface SeedAssistantTurnOptions extends SeedRootOptions {
  parts: readonly TranscriptPart[];
}

const seedAssistantTurn = Effect.fn("test.seedAssistantTurn")(function* ({
  conversationId,
  minute,
  parts: messageParts,
}: SeedAssistantTurnOptions) {
  const db = yield* PrismaService;
  const id = createId();
  const messageId = createId();
  const sortPath = rootSortPath(id, minute);
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id, sortPath },
    message: { id: messageId, parts: messageParts },
    settled: true,
  });

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      message: { id: messageId, role: "assistant", parts: [] },
      ...rows.message,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id, conversationId, sortPath, assistantMessageId: messageId },
  });
  yield* db.memberAgentConversationAssistantSegment.createMany({
    data: Array.map(rows.segments, toPrismaSegmentCreate),
  });
  yield* db.memberAgentConversationEvent.createMany({ data: rows.events });
  yield* db.memberAgentConversationAssistantItem.createMany({ data: Array.reverse(rows.items) });
  yield* db.memberAgentConversationAssistantItemDetail.createMany({ data: rows.details });

  return { id, messageId, rows };
});

const seedTranscript = Effect.fn("test.seedTranscript")(function* (conversationId: string) {
  const firstUser = yield* seedUserEvent({ conversationId, minute: 1 });
  const firstTurn = yield* seedAssistantTurn({ conversationId, minute: 2, parts: LONG_TURN });
  const secondUser = yield* seedUserEvent({ conversationId, minute: 3 });
  const secondTurn = yield* seedAssistantTurn({ conversationId, minute: 4, parts: SHORT_TURN });
  const order = [
    firstUser.id,
    firstTurn.id,
    ...Array.map(firstTurn.rows.events, ({ id }) => id),
    secondUser.id,
    secondTurn.id,
    ...Array.map(secondTurn.rows.events, ({ id }) => id),
  ];

  return { firstUser, firstTurn, secondUser, secondTurn, order };
});

interface SeededTurn {
  id: string;
  messageId: string;
}

const segmentIdOf = ({ id, messageId }: SeededTurn, anchor: number) =>
  transcriptChildId({ parentId: id, messageId, anchor });

interface CursorRow {
  id: string;
  sortPath: string;
}

const cursorOf = (rows: readonly CursorRow[]) =>
  Option.match(Array.last(rows), {
    onNone: () => null,
    onSome: ({ id, sortPath }) => ({ id, sortPath }),
  });

const idsOf = (rows: readonly Pick<CursorRow, "id">[]) => Array.map(rows, ({ id }) => id);

interface DetailLookup {
  conversationId: string;
  itemId: string;
  ctx: typeof brunoContext;
}

const detailOf = ({ ctx, ...args }: DetailLookup) =>
  runZQL(aiQueries.chainItemDetail.fn({ args, ctx }));

describe("ai.conversationEvents transcript tiers", () => {
  it.effect(
    "pages roots and segment children in sortPath order across a turn boundary",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const { firstTurn, order } = yield* seedTranscript(conversationId);
        yield* seedSystemEvent({
          conversationId,
          minute: 5,
          kind: "coding-command-completed",
          data: { summary: "command finished" },
        });
        const page = (dir: PaginationDir, start: CursorRow | null) =>
          runZQL(
            aiQueries.conversationEvents.fn({
              args: { conversationId, dir, limit: 5, start },
              ctx: brunoContext,
            }),
          );

        const forwardFirst = yield* page("forward", null);
        const forwardSecond = yield* page("forward", cursorOf(forwardFirst));
        const forwardThird = yield* page("forward", cursorOf(forwardSecond));
        const backwardFirst = yield* page("backward", null);
        const backwardSecond = yield* page("backward", cursorOf(backwardFirst));
        const backwardThird = yield* page("backward", cursorOf(backwardSecond));
        const forward = [...forwardFirst, ...forwardSecond, ...forwardThird];

        expect(order).toHaveLength(12);
        expect(idsOf(forwardFirst)).toStrictEqual(order.slice(0, 5));
        expect(idsOf(forwardSecond)).toStrictEqual(order.slice(5, 10));
        expect(idsOf(forwardThird)).toStrictEqual(order.slice(10));
        expect(idsOf([...backwardFirst, ...backwardSecond, ...backwardThird])).toStrictEqual(
          Array.reverse(order),
        );
        expect(
          Array.map(forward, ({ assistantSegment }) => assistantSegment?.kind ?? null),
        ).toStrictEqual([
          null,
          null,
          "chain",
          "text",
          "chain",
          "text",
          "footer",
          null,
          null,
          "chain",
          "text",
          "footer",
        ]);
        expect(forward.slice(2, 7).every(({ parentId }) => parentId === firstTurn.id)).toBe(true);
        expect(forward[3]?.assistantSegment?.part).toEqual(LONG_TURN[12]);
        expect(forward[1]?.assistantMessage?.transcriptSummary).toEqual(
          firstTurn.rows.message.transcriptSummary,
        );
        expect(forward[1]?.assistantMessage).not.toHaveProperty("items");
        expect(forward[1]?.assistantMessage).not.toHaveProperty("segments");
        expect(forward[6]?.assistantSegment?.assistantMessage?.id).toBe(firstTurn.messageId);
        expect(forward[6]?.assistantSegment?.assistantMessage?.transcriptSummary).toEqual(
          firstTurn.rows.message.transcriptSummary,
        );
        expect(forward[6]?.assistantSegment?.assistantMessage).toHaveProperty("attachments");
        expect(forward[6]?.assistantSegment?.assistantMessage).toHaveProperty("reactions");
        expect(forward[6]?.assistantSegment?.assistantMessage).not.toHaveProperty("segments");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversationMessages", () => {
  it.effect(
    "returns only root events, newest first, with compaction but no other system events",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const { firstUser, firstTurn, secondUser, secondTurn } =
          yield* seedTranscript(conversationId);
        const compaction = yield* seedSystemEvent({
          conversationId,
          minute: 5,
          kind: "compaction",
          data: { status: "done", summary: "Earlier context.", durationMs: 1200 },
        });
        yield* seedSystemEvent({
          conversationId,
          minute: 6,
          kind: "coding-command-completed",
          data: { summary: "command finished" },
        });
        const roots = (limit: number, ctx: typeof brunoContext) =>
          runZQL(
            aiQueries.conversationMessages.fn({
              args: { conversationId, dir: "backward", limit, start: null },
              ctx,
            }),
          );

        const all = yield* roots(AGENT_CONVERSATION_MESSAGES_LIMIT, brunoContext);
        const latest = yield* roots(3, brunoContext);
        const outsider = yield* roots(AGENT_CONVERSATION_MESSAGES_LIMIT, fabiaContext);

        expect(idsOf(all)).toStrictEqual([
          compaction,
          secondTurn.id,
          secondUser.id,
          firstTurn.id,
          firstUser.id,
        ]);
        expect(all.every(({ parentId }) => parentId === null)).toBe(true);
        expect(all[1]?.assistantMessage?.id).toBe(secondTurn.messageId);
        expect(all[2]?.userMessage?.id).toBe(secondUser.userMessageId);
        expect(all[0]?.systemEvent?.kind).toBe("compaction");
        expect(idsOf(latest)).toStrictEqual([compaction, secondTurn.id, secondUser.id]);
        expect(outsider).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.chainItems", () => {
  it.effect(
    "returns the visible items of one chain in part order",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const turn = yield* seedAssistantTurn({ conversationId, minute: 1, parts: LONG_TURN });
        const itemsOf = (segmentId: string) =>
          runZQL(
            aiQueries.chainItems.fn({ args: { conversationId, segmentId }, ctx: brunoContext }),
          );

        const opening = yield* itemsOf(segmentIdOf(turn, 0));
        const closing = yield* itemsOf(segmentIdOf(turn, 13));

        expect(
          turn.rows.items.some(
            ({ segmentId, hidden }) => segmentId === segmentIdOf(turn, 0) && hidden,
          ),
        ).toBe(true);
        expect(Array.map(opening, ({ partIndex }) => partIndex)).toStrictEqual(Array.range(1, 11));
        expect(Array.map(opening, ({ id }) => id)).toStrictEqual(
          Array.map(Array.range(1, 11), (partIndex) => transcriptItemId(turn.messageId, partIndex)),
        );
        expect(opening[0]?.preview).toEqual(turn.rows.items[1]?.preview);
        expect(Array.map(closing, ({ partIndex }) => partIndex)).toStrictEqual([14]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "serves a member grantee but no rows to a non-member or through another conversation id",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const fabiasConversationId = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const turn = yield* seedAssistantTurn({ conversationId, minute: 1, parts: LONG_TURN });
        const segmentId = segmentIdOf(turn, 0);

        const outsider = yield* runZQL(
          aiQueries.chainItems.fn({ args: { conversationId, segmentId }, ctx: fabiaContext }),
        );
        const crossed = yield* runZQL(
          aiQueries.chainItems.fn({
            args: { conversationId: fabiasConversationId, segmentId },
            ctx: fabiaContext,
          }),
        );
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });
        const grantee = yield* runZQL(
          aiQueries.chainItems.fn({ args: { conversationId, segmentId }, ctx: fabiaContext }),
        );

        expect(outsider).toStrictEqual([]);
        expect(crossed).toStrictEqual([]);
        expect(grantee).toHaveLength(11);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.turnTextSegments", () => {
  it.effect(
    "returns one turn's text segments in anchor order to readers only",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const fabiasConversationId = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const turn = yield* seedAssistantTurn({ conversationId, minute: 1, parts: LONG_TURN });
        yield* seedAssistantTurn({ conversationId, minute: 2, parts: SHORT_TURN });
        const textOf = (args: { conversationId: string; ctx: typeof brunoContext }) =>
          runZQL(
            aiQueries.turnTextSegments.fn({
              args: { conversationId: args.conversationId, messageId: turn.messageId },
              ctx: args.ctx,
            }),
          );

        const owner = yield* textOf({ conversationId, ctx: brunoContext });
        const outsider = yield* textOf({ conversationId, ctx: fabiaContext });
        const crossed = yield* textOf({ conversationId: fabiasConversationId, ctx: fabiaContext });
        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });
        const grantee = yield* textOf({ conversationId, ctx: fabiaContext });

        expect(Array.map(owner, ({ anchor }) => anchor)).toStrictEqual([12, 15]);
        expect(Array.map(owner, ({ part }) => part)).toEqual([LONG_TURN[12], LONG_TURN[15]]);
        expect(owner.every(({ kind }) => kind === "text")).toBe(true);
        expect(outsider).toStrictEqual([]);
        expect(crossed).toStrictEqual([]);
        expect(Array.map(grantee, ({ anchor }) => anchor)).toStrictEqual([12, 15]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.chainItemDetail", () => {
  it.effect(
    "returns the full part of an item to readers only",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const fabiasConversationId = yield* seedConversation({
          memberId: FABIA_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const turn = yield* seedAssistantTurn({ conversationId, minute: 1, parts: LONG_TURN });
        const toolItemId = transcriptItemId(turn.messageId, 14);

        const tool = yield* detailOf({ conversationId, itemId: toolItemId, ctx: brunoContext });
        const hiddenStep = yield* detailOf({
          conversationId,
          itemId: transcriptItemId(turn.messageId, 0),
          ctx: brunoContext,
        });
        const outsider = yield* detailOf({ conversationId, itemId: toolItemId, ctx: fabiaContext });
        const crossed = yield* detailOf({
          conversationId: fabiasConversationId,
          itemId: toolItemId,
          ctx: fabiaContext,
        });

        expect(tool?.itemId).toBe(toolItemId);
        expect(tool?.part).toEqual(LONG_TURN[14]);
        expect(hiddenStep?.part).toEqual(LONG_TURN[0]);
        expect(outsider).toBeUndefined();
        expect(crossed).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("ai.conversationEventByMessageId transcript tiers", () => {
  it.effect(
    "resolves the parent turn event, never a segment child",
    () =>
      Effect.gen(function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: at(0),
        });
        const { firstTurn, secondUser } = yield* seedTranscript(conversationId);
        const byMessageId = (messageId: string) =>
          runZQL(
            aiQueries.conversationEventByMessageId.fn({
              args: { conversationId, messageId },
              ctx: brunoContext,
            }),
          );

        const turn = yield* byMessageId(firstTurn.messageId);
        const user = yield* byMessageId(secondUser.userMessageId);

        expect(turn?.id).toBe(firstTurn.id);
        expect(turn?.parentId).toBeNull();
        expect(turn?.assistantSegmentId).toBeNull();
        expect(turn?.assistantMessage?.id).toBe(firstTurn.messageId);
        expect(user?.id).toBe(secondUser.id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

const PAGE = { dir: "backward", limit: 50, start: null } as const;

describe("agent transcript conversation gates", () => {
  it("keeps the conversation gate a planned join, since every turn rewrites the conversation row", () => {
    const args = { conversationId: "conversation-1" };
    const gates = [
      queryJoins(
        aiQueries.conversationEvents.fn({ args: { ...args, ...PAGE }, ctx: brunoContext }),
      ),
      queryJoins(aiQueries.queuedMessages.fn({ args, ctx: brunoContext })),
      queryJoins(aiQueries.conversationTasks.fn({ args, ctx: brunoContext })),
    ];

    for (const joins of gates) {
      const gate = joins.find(({ path }) => path.endsWith(">conversation"));

      expect(gate).toMatchObject({ scalar: undefined, pins: ["id"] });
    }
  });

  it("drives each transcript's conversation gate from its own rows", () => {
    const conversationId = "conversation-1";
    const transcripts = [
      queryJoins(
        aiQueries.conversationEvents.fn({ args: { conversationId, ...PAGE }, ctx: brunoContext }),
      ),
      queryJoins(
        aiQueries.conversationMessages.fn({ args: { conversationId, ...PAGE }, ctx: brunoContext }),
      ),
      queryJoins(
        aiQueries.chainItems.fn({
          args: { conversationId, segmentId: "segment-1" },
          ctx: brunoContext,
        }),
      ),
      queryJoins(
        aiQueries.turnTextSegments.fn({
          args: { conversationId, messageId: "message-1" },
          ctx: brunoContext,
        }),
      ),
      queryJoins(
        aiQueries.chainItemDetail.fn({
          args: { conversationId, itemId: "item-1" },
          ctx: brunoContext,
        }),
      ),
    ];

    for (const joins of transcripts) {
      const gate = joins.find(({ path }) => path.endsWith(">conversation"));

      expect(gate).toMatchObject({ flip: false, scalar: undefined, pins: ["id"] });
    }
  });
});
