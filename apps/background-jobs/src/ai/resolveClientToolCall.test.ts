import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaClientService,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { transcriptItemId, transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { deterministicUlid } from "@reintersect/database/ulid";
import { type ActivityReasonEntry, activitySubjectKey } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer, migratedActivityFields } from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order, TestClock } from "effect";
import { resolveClientToolCall } from "./resolveClientToolCall";

const CONVERSATION_ID = "client-tool-chat";

const REPLY_ID = "client-tool-reply";

const TOOL_CALL_ID = "choice-1";

const FINISHED_AT = 2000;

const RESOLVED_AT = Date.UTC(2026, 8, 30, 12);

const SUBJECT = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const PARENT_ID = deterministicUlid(Date.UTC(2026, 8, 30), REPLY_ID);

const PARENT_EVENT = { id: PARENT_ID, sortPath: PARENT_ID };

const QUESTION = {
  type: "tool-multiChoice",
  toolCallId: TOOL_CALL_ID,
  state: "input-available",
  input: {
    questions: [{ title: "Which inbox?", replies: [{ reply: "Personal" }, { reply: "Work" }] }],
  },
};

const ANSWER = {
  messageId: REPLY_ID,
  toolCallId: TOOL_CALL_ID,
  toolName: "multiChoice",
  output: { answers: [{ question: "Which inbox?", selected: "reply", reply: "Work" }] },
} satisfies ClientToolResult;

const parts = (...values: unknown[]) => values as AgentUIMessage["parts"];

const reply = (question: unknown) =>
  ({
    id: REPLY_ID,
    role: "assistant",
    parts: parts(
      { type: "step-start", startedAt: 1000 },
      { type: "reasoning", state: "done", text: "**Planning**" },
      question,
    ),
    metadata: {
      timing: {
        startedAt: 1000,
        finishedAt: FINISHED_AT,
        steps: [{ startedAt: 1000, finishedAt: FINISHED_AT }],
      },
    },
  }) as AgentUIMessage;

const ASKING = reply(QUESTION);

const ANSWERED = reply({ ...QUESTION, state: "output-available", output: ANSWER.output });

const QUESTION_ITEM_ID = transcriptItemId(REPLY_ID, 2);

interface Capture {
  readonly subject: unknown;
  readonly event: string;
  readonly properties: unknown;
  readonly timestamp: Date;
}

interface UpdateCall {
  readonly table: string;
  readonly args: unknown;
}

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const rowsOf = (message: AgentUIMessage) =>
  transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: PARENT_EVENT,
    message,
    settled: true,
  });

const byAnchor = Order.mapInput(Order.number, ({ anchor }: { anchor: number }) => anchor);

const expectedRows = (message: AgentUIMessage) => {
  const { segments, items, details } = plain(rowsOf(message));

  return { segments: Array.sort(segments, byAnchor), items, details };
};

const seedReply = Effect.fn("test.seedReply")(function* (sealed: boolean) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const rows = rowsOf(ASKING);
  const { completedAt, ...columns } = transcriptMessageData({
    message: ASKING,
    rows,
    seededAt: new Date(0),
  });

  yield* db.memberAgentConversation.create({
    data: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      conversationType: "claudeCode",
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: REPLY_ID,
      conversationId: CONVERSATION_ID,
      ...columns,
      completedAt: sealed ? completedAt : null,
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...PARENT_EVENT, conversationId: CONVERSATION_ID, assistantMessageId: REPLY_ID },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));
});

const storedRows = Effect.gen(function* () {
  const db = yield* PrismaService;

  const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
    where: { assistantMessageId: REPLY_ID },
    orderBy: { anchor: "asc" },
    omit: { createdAt: true, updatedAt: true },
  });
  const items = yield* db.memberAgentConversationAssistantItem.findMany({
    where: { assistantMessageId: REPLY_ID },
    orderBy: { partIndex: "asc" },
  });
  const details = yield* db.memberAgentConversationAssistantItemDetail.findMany({
    where: { item: { assistantMessageId: REPLY_ID } },
    orderBy: { item: { partIndex: "asc" } },
  });

  return { segments, items, details };
});

const storedMessage = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
    where: { id: REPLY_ID },
    select: { completedAt: true, transcriptSummary: true },
  }),
);

const recordingUpdates = (db: PrismaService, calls: UpdateCall[]) => {
  const record = (table: string, args: unknown) =>
    Effect.sync(() => {
      calls.push({ table, args });
    });
  const segments = db.memberAgentConversationAssistantSegment;
  const items = db.memberAgentConversationAssistantItem;
  const details = db.memberAgentConversationAssistantItemDetail;
  const segmentUpdate: typeof segments.update = (args) =>
    record("segment", args).pipe(Effect.zipRight(segments.update(args)));
  const itemUpdate: typeof items.update = (args) =>
    record("item", args).pipe(Effect.zipRight(items.update(args)));
  const detailUpdate: typeof details.update = (args) =>
    record("detail", args).pipe(Effect.zipRight(details.update(args)));

  return {
    ...db,
    memberAgentConversationAssistantSegment: { ...segments, update: segmentUpdate },
    memberAgentConversationAssistantItem: { ...items, update: itemUpdate },
    memberAgentConversationAssistantItemDetail: { ...details, update: detailUpdate },
  };
};

const failingItemUpdates = (db: PrismaService) => {
  const items = db.memberAgentConversationAssistantItem;
  const update: typeof items.update = () => Effect.dieMessage("simulated transcript outage");

  return { ...db, memberAgentConversationAssistantItem: { ...items, update } };
};

const updatedRows = (calls: ReadonlyArray<UpdateCall>) =>
  Array.sort(
    Array.map(calls, ({ table, args }) => {
      const { where } = args as { where: { id?: string; itemId?: string } };

      return `${table}:${where.id ?? where.itemId}`;
    }),
    Order.string,
  );

const analyticsLayer = (captures: Capture[], failCapture = false) =>
  Layer.succeed(AnalyticsService, {
    forSubject: (subject: unknown) => ({
      capture: (event: string, properties: unknown, options: { timestamp: Date }) =>
        failCapture
          ? Effect.die("analytics unavailable")
          : Effect.sync(() => {
              captures.push({ subject, event, properties, timestamp: options.timestamp });
            }),
    }),
  } as unknown as AnalyticsService);

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const testLayer = (captures: Capture[], failCapture = false) =>
  Layer.mergeAll(createAllDbsLayer({ seed: true }), analyticsLayer(captures, failCapture), FlagOn);

const resolve = (chatId = CONVERSATION_ID) =>
  resolveClientToolCall({ chatId, subject: SUBJECT, ...ANSWER });

const QUESTION_SUBJECT_KEY = activitySubjectKey("agentChat", CONVERSATION_ID);

const reasonEntry = (
  reason: ActivityReasonEntry["reason"],
  tier: ActivityReasonEntry["tier"],
): ActivityReasonEntry => ({
  reason,
  tier,
  actorId: null,
  at: FINISHED_AT,
  sourceKey: `n-${reason}`,
  target: null,
  verb: null,
});

interface SeedChatItemOptions {
  readonly memberId: string;
  readonly reasons: Array.NonEmptyReadonlyArray<ActivityReasonEntry>;
}

const seedChatItem = Effect.fn("test.seedChatItem")(function* ({
  memberId,
  reasons,
}: SeedChatItemOptions) {
  const db = yield* PrismaService;

  const lead = Array.lastNonEmpty(reasons);
  const at = new Date(FINISHED_AT);

  yield* db.activityItem.create({
    data: {
      memberId,
      subjectKey: QUESTION_SUBJECT_KEY,
      subjectKind: "agentChat",
      subjectId: CONVERSATION_ID,
      tier: lead.tier,
      reason: lead.reason,
      reasonAt: at,
      reasons: [...reasons],
      sourceKeys: Array.map(reasons, ({ sourceKey }) => sourceKey),
      lastEventAt: at,
      ...migratedActivityFields({ subject: { kind: "agentChat", id: CONVERSATION_ID }, reasons }),
    },
  });
});

const chatItem = (memberId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.activityItem.findUniqueOrThrow({
      where: { memberId_subjectKey: { memberId, subjectKey: QUESTION_SUBJECT_KEY } },
      select: { state: true, tier: true, reason: true, sourceKeys: true },
    }),
  );

describe("resolveClientToolCall", () => {
  it.effect("writes only the answered item, its detail and the chain summary", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const calls: UpdateCall[] = [];
      const chain = Option.getOrThrow(
        Array.findFirst(rowsOf(ASKING).segments, ({ kind }) => kind === "chain"),
      );

      yield* seedReply(true);

      const resolved = yield* resolve().pipe(
        Effect.provideService(PrismaService, recordingUpdates(db, calls)),
      );

      expect(plain(Option.getOrThrow(resolved))).toStrictEqual(plain(ANSWERED));
      expect(updatedRows(calls)).toStrictEqual(
        Array.sort(
          [`detail:${QUESTION_ITEM_ID}`, `item:${QUESTION_ITEM_ID}`, `segment:${chain.id}`],
          Order.string,
        ),
      );
      expect(yield* storedRows).toEqual(expectedRows(ANSWERED));
      expect(yield* storedMessage).toStrictEqual({
        completedAt: new Date(FINISHED_AT),
        transcriptSummary: plain(rowsOf(ANSWERED).message.transcriptSummary),
      });
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("clears the pending prompt on a reply that never sealed", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      yield* seedReply(false);
      yield* resolve();

      expect(yield* storedRows).toEqual(expectedRows(ANSWERED));
      expect(yield* storedMessage).toMatchObject({
        completedAt: null,
        transcriptSummary: { pendingClientTools: [] },
      });
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("captures one committed resolution and ignores the replay", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      const replayed: UpdateCall[] = [];

      yield* seedReply(true);
      yield* TestClock.setTime(RESOLVED_AT);

      expect(Option.isSome(yield* resolve())).toBe(true);

      const replay = yield* resolve().pipe(
        Effect.provideService(PrismaService, recordingUpdates(db, replayed)),
      );

      expect(Option.isNone(replay)).toBe(true);
      expect(replayed).toStrictEqual([]);
      expect(captures).toStrictEqual([
        {
          subject: SUBJECT,
          event: "agent_client_tool_resolved",
          properties: {
            conversation_id: CONVERSATION_ID,
            message_id: REPLY_ID,
            tool_call_id: TOOL_CALL_ID,
            tool_name: "multiChoice",
            resolution: "answered",
            agent_kind: "claudeCode",
            $insert_id: `agent-client-tool-${REPLY_ID}-${TOOL_CALL_ID}`,
          },
          timestamp: new Date(RESOLVED_AT),
        },
      ]);
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("skips a message outside the conversation", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      yield* seedReply(true);

      expect(Option.isNone(yield* resolve("another-chat"))).toBe(true);
      expect(yield* storedRows).toEqual(expectedRows(ASKING));
      expect(captures).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("captures nothing and keeps the prompt pending when the write fails", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedReply(true);

      const exit = yield* resolve().pipe(
        Effect.provideService(PrismaService, failingItemUpdates(db)),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(captures).toStrictEqual([]);
      expect(yield* storedRows).toEqual(expectedRows(ASKING));
      expect(yield* storedMessage).toMatchObject({
        transcriptSummary: { pendingClientTools: [{ toolCallId: TOOL_CALL_ID }] },
      });
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("settles the question for every member and keeps their own reasons", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      yield* TestClock.setTime(RESOLVED_AT);
      yield* seedReply(true);
      yield* seedChatItem({
        memberId: BRUNO_MEMBER_ID,
        reasons: [reasonEntry("agentQuestion", "needsYou")],
      });
      yield* seedChatItem({
        memberId: FABIA_MEMBER_ID,
        reasons: [
          reasonEntry("agentShared", "worthKnowing"),
          reasonEntry("agentNeedsInput", "needsYou"),
        ],
      });

      expect(Option.isSome(yield* resolve())).toBe(true);
      expect(yield* chatItem(BRUNO_MEMBER_ID)).toMatchObject({
        state: "seen",
        tier: "worthKnowing",
      });
      expect(yield* chatItem(FABIA_MEMBER_ID)).toStrictEqual({
        state: "new",
        tier: "worthKnowing",
        reason: "agentShared",
        sourceKeys: ["n-agentShared", "n-agentNeedsInput"],
      });
    }).pipe(Effect.provide(testLayer(captures)));
  });

  it.effect("keeps the committed answer when analytics fails", () => {
    const captures: Capture[] = [];

    return Effect.gen(function* () {
      yield* seedReply(true);

      expect(Option.isSome(yield* resolve())).toBe(true);
      expect(Option.isNone(yield* resolve())).toBe(true);
      expect(yield* storedRows).toEqual(expectedRows(ANSWERED));
    }).pipe(Effect.provide(testLayer(captures, true)));
  });
});
