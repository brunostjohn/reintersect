import type { ChatImportScheduledCall } from "#chatImport/types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { MeilisearchTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import { Array, ConfigProvider, Effect, Option, Order, Ref, TestClock } from "effect";
import {
  archiveSeed,
  CHAT_IMPORT_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  runCircleToEnd,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { ChatImportSchedulingRecorder } from "#chatImport/scheduling";
import { runBackfillPass } from "#chatImport/structure/pass";
import { startStructureBackfill } from "#chatImport/structure/start";
import { decodeStructureState, weekWindow } from "#chatImport/structure/state";
import {
  runStructureStep,
  skipFailedStructureStep,
  structureRequestKey,
} from "#chatImport/structure/step";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { NotificationsTest } from "#testFixtures/notifications";

const TEAM_ID = ALL_HANDS_TEAM_ID;

const PARENT_TS = "1785578400.000100";

const REPLY_TS = "1785578460.000200";

const LOOSE_TS = "1785578520.000300";

const MAX_STEPS = 40;

const cascadeOnly = Effect.withConfigProvider(
  ConfigProvider.fromMap(
    new Map([
      ["AI_STRUCTURING_PLACEMENT_PRIMARY", "cascade"],
      ["AI_STRUCTURING_PLACEMENT_SHADOW", "none"],
    ]),
  ),
);

const importedHistory = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedChatImport({ teamId: TEAM_ID });
  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveSeed({
        id: "sam_structure_parent",
        ts: PARENT_TS,
        kind: "threadParent",
        text: "Deploy is stuck on the migration step. Can someone look?",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_structure_reply",
        ts: REPLY_TS,
        kind: "threadReply",
        authorId: MEMBER_PERSON,
        sourceThreadId: PARENT_TS,
        text: "Looking now, the lock is held by the old worker",
        teamId: TEAM_ID,
      }),
      archiveSeed({ id: "sam_structure_loose", ts: LOOSE_TS, text: "Lunch?", teamId: TEAM_ID }),
    ],
  });
  yield* runCircleToEnd({ teamId: TEAM_ID });

  const rows = yield* db.chatArchiveMessage.findMany({
    where: { importId: CHAT_IMPORT_ID },
    orderBy: { createdAt: "asc" },
    select: { commentId: true },
  });

  return Array.sort(
    Array.filterMap(rows, ({ commentId }) => Option.fromNullable(commentId)),
    Order.string,
  );
});

const importRow = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } }),
);

type StructureCall = Extract<ChatImportScheduledCall, { readonly job: "structure" }>;

const isStructureCall = (call: { readonly job: string }): call is StructureCall =>
  call.job === "structure";

const structureCalls = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get).pipe(
  Effect.map(Array.filter(isStructureCall)),
);

const primaryLogs = (messageIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.messagePlacementLog.findMany({
      where: { messageId: { in: [...messageIds] }, role: "primary" },
      select: { messageId: true, requestKey: true, outcome: true },
      orderBy: { messageId: "asc" },
    }),
  );

const runToEnd = Effect.iterate(0, {
  while: (runs) => runs >= 0 && runs < MAX_STEPS,
  body: (runs) =>
    Effect.gen(function* () {
      const { structureStep, structureStatus } = yield* importRow;

      if (structureStatus === "completed") return -1;

      yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: structureStep });

      return runs + 1;
    }),
});

const provided = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.andThen(TestClock.setTime(Date.now()), effect).pipe(
    cascadeOnly,
    Effect.locally(MemoryFeatureGateOverride, true),
    Effect.provide(ChatImportTestLayer),
  );

describe("startStructureBackfill", () => {
  it.effect(
    "queues the backfill once a chat import has written its history",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* importedHistory;

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(false);
        expect(yield* importRow).toMatchObject({
          structureStatus: "queued",
          structureSpentUsd: 0,
          structureMessagesTotal: 3,
          structureMessagesDone: 0,
          structureStep: 0,
        });
        expect(yield* structureCalls).toEqual([
          { job: "structure", importId: CHAT_IMPORT_ID, step: 0 },
        ]);

        const saved = yield* db.chatImportPrivate.findUniqueOrThrow({
          where: { importId: CHAT_IMPORT_ID },
          select: { structureState: true },
        });

        expect(decodeStructureState(saved.structureState)).toMatchObject({
          _tag: "Some",
          value: { order: [TEAM_ID], week: 0, phase: "place", weeks: 1 },
        });
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves an archive import alone",
    () =>
      Effect.gen(function* () {
        yield* seedChatImport({ teamId: TEAM_ID, historyMode: "archive" });

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(false);
        expect((yield* importRow).structureStatus).toBe("idle");
        expect(yield* structureCalls).toEqual([]);
      }).pipe(provided),
    { timeout: 60_000 },
  );
});

describe("runStructureStep", () => {
  it.effect(
    "places a batch, logs every message, then finishes without notifying anyone",
    () =>
      Effect.gen(function* () {
        const messageIds = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("stale");
        expect(yield* importRow).toMatchObject({
          structureStatus: "running",
          structureStep: 1,
          structureMessagesDone: 3,
        });
        expect(Array.map(yield* primaryLogs(messageIds), ({ requestKey }) => requestKey)).toEqual(
          Array.map(messageIds, () => structureRequestKey(CHAT_IMPORT_ID, 0)),
        );

        yield* runToEnd;

        expect(yield* importRow).toMatchObject({
          structureStatus: "completed",
          structureMessagesDone: 3,
        });
        expect((yield* importRow).structureCompletedAt).not.toBeNull();
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);

        const conversations = yield* Effect.flatMap(PrismaService, (db) =>
          db.teamMessageBoardPost.findMany({
            where: { teamId: TEAM_ID, fromChat: true },
            select: { id: true },
          }),
        );
        const indexed = Array.map((yield* (yield* MeilisearchTest).getPosts).added, ({ id }) => id);

        expect(indexed).toEqual(expect.arrayContaining(Array.map(conversations, ({ id }) => id)));
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps sorting however much the import has already spent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* importedHistory;
        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* db.chatImport.update({
          where: { id: CHAT_IMPORT_ID },
          data: { structureSpentUsd: 1000 },
        });

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* importRow).toMatchObject({
          structureStatus: "running",
          structureStep: 1,
          structureMessagesDone: 3,
        });
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "steps aside while the circle has live messages waiting",
    () =>
      Effect.gen(function* () {
        const messageIds = yield* importedHistory;
        const sentAt = Date.now();

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: TEAM_ID,
            id: createId(),
            eventId: createUlid(sentAt),
            createdAt: sentAt,
            content: textDocument("is the deploy fixed?"),
          },
          ctx: BRUNO_CTX,
        });

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* primaryLogs(messageIds)).toEqual([]);
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 0 });

        const [, retry] = yield* structureCalls;

        expect(retry).toMatchObject({ job: "structure", step: 1 });
        expect(retry?.delayMs ?? 0).toBeGreaterThan(0);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "picks a batch up from its log after a crash instead of placing it twice",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const messageIds = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        const saved = yield* db.chatImportPrivate.findUniqueOrThrow({
          where: { importId: CHAT_IMPORT_ID },
          select: { structureState: true },
        });
        const state = Option.getOrThrow(decodeStructureState(saved.structureState));

        yield* runBackfillPass({
          importId: CHAT_IMPORT_ID,
          teamId: TEAM_ID,
          requestKey: structureRequestKey(CHAT_IMPORT_ID, 0),
          ...weekWindow(state),
        });

        const logged = Array.map(yield* primaryLogs(messageIds), ({ messageId }) => messageId);

        expect(logged).toEqual(messageIds);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(Array.map(yield* primaryLogs(messageIds), ({ messageId }) => messageId)).toEqual(
          logged,
        );
        expect((yield* importRow).structureStep).toBe(1);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "moves past a batch that kept failing, marking its messages as tried",
    () =>
      Effect.gen(function* () {
        const messageIds = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(yield* skipFailedStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe(true);
        expect(Array.map(yield* primaryLogs(messageIds), ({ outcome }) => outcome)).toEqual([
          "failed",
          "failed",
          "failed",
        ]);
        expect((yield* importRow).structureStep).toBe(1);

        const [, next] = yield* structureCalls;

        expect(next?.delayMs ?? 0).toBeGreaterThan(0);
      }).pipe(provided),
    { timeout: 60_000 },
  );
});
