import type { ArchiveSeed } from "#chatImport/chat/testFixtures";
import type { CountLivePendingOptions } from "#chatImport/structure/targets";
import type { ChatImportScheduledCall } from "#chatImport/types";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { MeilisearchTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import {
  Array,
  Cause,
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Layer,
  Option,
  Order,
  Ref,
  Schema,
  TestClock,
} from "effect";
import { beforeEach, vi } from "vitest";
import {
  archiveSeed,
  CHAT_CHANNEL,
  CHAT_IMPORT_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  runCircleToEnd,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { ChatImportSchedulingRecorder } from "#chatImport/scheduling";
import {
  STRUCTURE_FAILED_STEP_DELAY,
  STRUCTURE_PLACE_BATCH,
} from "#chatImport/structure/constants";
import { structureLaneKey } from "#chatImport/structure/lanes";
import { runBackfillPass } from "#chatImport/structure/pass";
import { startStructureBackfill } from "#chatImport/structure/start";
import { cardsOf, decodeStructureState, weekWindow } from "#chatImport/structure/state";
import { runStructureStep, skipFailedStructureStep } from "#chatImport/structure/step";
import { CardTaskModel } from "#circleChat/cards/model";
import { CircleChatSchedulingRecorder } from "#circleChat/periodicScheduling";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { NotificationsTest } from "#testFixtures/notifications";

const followUps = vi.hoisted(() => ({
  memory: [] as Array<string>,
  stories: [] as Array<unknown>,
  failMemory: false,
  storyDefects: 0,
}));

const lanes = vi.hoisted(() => ({
  failing: [] as Array<string>,
  crashing: [] as Array<string>,
  failingPosts: [] as Array<string>,
}));

vi.mock("#chatImport/memoryCursor", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");
  const original = await importOriginal<typeof import("#chatImport/memoryCursor")>();

  return {
    ...original,
    advanceImportedPostMemoryCursor: (postId: string) =>
      lanes.failingPosts.includes(postId)
        ? EffectModule.fail({ _tag: "CardTestFailure" as const })
        : original.advanceImportedPostMemoryCursor(postId),
    advanceImportedPostMemoryCursors: (importId: string) =>
      followUps.failMemory
        ? EffectModule.fail({ _tag: "MemoryCursorTestFailure" as const })
        : EffectModule.sync(() => {
            followUps.memory.push(importId);
          }),
  };
});

vi.mock("#chatImport/structure/targets", async (importOriginal) => {
  const { Effect: EffectModule } = await import("effect");
  const original = await importOriginal<typeof import("#chatImport/structure/targets")>();

  return {
    ...original,
    hasLivePending: (options: CountLivePendingOptions) => {
      if (lanes.crashing.includes(options.teamId)) {
        return EffectModule.die(new Error("The lane crashed"));
      }

      return lanes.failing.includes(options.teamId)
        ? EffectModule.fail({ _tag: "LaneTestFailure" as const })
        : original.hasLivePending(options);
    },
  };
});

vi.mock("#stories/jobs/importDetection", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    requestImportStoryDetection: (options: unknown) =>
      EffectModule.suspend(() => {
        if (followUps.storyDefects > 0) {
          followUps.storyDefects -= 1;

          return EffectModule.die(new Error("Story detection crashed"));
        }

        followUps.stories.push(options);

        return EffectModule.void;
      }),
  };
});

beforeEach(() => {
  followUps.memory.length = 0;
  followUps.stories.length = 0;
  followUps.failMemory = false;
  followUps.storyDefects = 0;
  lanes.failing.length = 0;
  lanes.crashing.length = 0;
  lanes.failingPosts.length = 0;
});

const TEAM_ID = ALL_HANDS_TEAM_ID;

const SECOND_TEAM_ID = BRUNO_TEAM_ID;

const SECOND_CHANNEL = "C_DESIGN";

const PARENT_TS = "1785578400.000100";

const REPLY_TS = "1785578460.000200";

const LOOSE_TS = "1785578520.000300";

const DESIGN_TS = "1785578490.000400";

const BUSY_FIRST_AT = 1_785_578_520;

const SMALL_NEW_TS = "1785578000.000100";

const SMALL_OLD_TS = "1784886800.000100";

const THREAD_FIRST_AT = 1_785_578_400;

const OLD_PARENT_TS = "1776938400.000100";

const OLD_REPLY_TS = "1776938460.000200";

const MAX_STEPS = 40;

const FAILED_STEP_MS = Duration.toMillis(STRUCTURE_FAILED_STEP_DELAY);

const LINE = "Lin found the old worker holding the migration lock";

const ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
    relayed: [],
  },
  line: { line: LINE, show: true },
  title: { title: "Stuck deploy migration" },
  settled: { proposals: [] },
};

const AnsweringCardModel = Layer.succeed(
  CardTaskModel,
  new CardTaskModel({
    generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
      Effect.succeed<CardModelResponse<A>>({
        value: Schema.decodeUnknownOption(request.schema)(ANSWERS[request.context.task]),
        costUsd: Option.some(0.001),
      }),
  }),
);

const CASCADE_CONFIG: ReadonlyArray<readonly [string, string]> = [
  ["AI_STRUCTURING_PLACEMENT_PRIMARY", "cascade"],
  ["AI_STRUCTURING_PLACEMENT_SHADOW", "none"],
];

const cascadeOnly = Effect.withConfigProvider(ConfigProvider.fromMap(new Map(CASCADE_CONFIG)));

const shadowVisibility = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([...CASCADE_CONFIG, ["STRUCTURING_VISIBILITY", "shadow"]])),
);

const commentIdOf = (archiveId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatArchiveMessage.findUniqueOrThrow({
      where: { id: archiveId },
      select: { commentId: true, comment: { select: { postId: true } } },
    }),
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
  const loose = yield* commentIdOf("sam_structure_loose");
  const thread = yield* commentIdOf("sam_structure_parent");

  return {
    messageIds: Array.sort(
      Array.filterMap(rows, ({ commentId }) => Option.fromNullable(commentId)),
      Order.string,
    ),
    looseId: loose.commentId ?? "",
    threadPostId: thread.comment?.postId ?? "",
  };
});

const importRow = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } }),
);

const savedState = Effect.flatMap(PrismaService, (db) =>
  db.chatImportPrivate.findUniqueOrThrow({
    where: { importId: CHAT_IMPORT_ID },
    select: { structureState: true },
  }),
).pipe(Effect.map(({ structureState }) => decodeStructureState(structureState)));

const importCalls = Effect.flatMap(ChatImportSchedulingRecorder, Ref.get);

type StructureCall = Extract<ChatImportScheduledCall, { readonly job: "structure" }>;

const isStructureCall = (call: { readonly job: string }): call is StructureCall =>
  call.job === "structure";

const structureCalls = importCalls.pipe(Effect.map(Array.filter(isStructureCall)));

const callsFor = (job: string) =>
  importCalls.pipe(Effect.map(Array.filter((call) => call.job === job)));

const statusProposalCalls = Effect.flatMap(CircleChatSchedulingRecorder, Ref.get).pipe(
  Effect.map(Array.filter(({ job }) => job === "statusProposals")),
);

const structureLogs = (messageIds: ReadonlyArray<string>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.messagePlacementLog.findMany({
      where: {
        messageId: { in: [...messageIds] },
        role: "primary",
        requestKey: { startsWith: `chat-import-structure:${CHAT_IMPORT_ID}:` },
      },
      select: { messageId: true, requestKey: true, outcome: true, pass: true },
      orderBy: [{ messageId: "asc" }, { requestKey: "asc" }],
    }),
  );

const placeLogs = (messageIds: ReadonlyArray<string>) =>
  structureLogs(messageIds).pipe(Effect.map(Array.filter(({ pass }) => pass === "place")));

const cardOf = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationCard.findUniqueOrThrow({
      where: { id: postId },
      select: { whereStands: true },
    }),
  );

const structureCardTasks = (postId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.cardTaskLog.count({
      where: { postId, requestKey: { startsWith: `chat-import-structure:${CHAT_IMPORT_ID}:` } },
    }),
  );

const savedCircle = (teamId: string) =>
  Effect.map(savedState, (state) =>
    Option.getOrThrow(
      Option.flatMap(state, ({ circles }) =>
        Array.findFirst(circles, (circle) => circle.teamId === teamId),
      ),
    ),
  );

const sendLiveMessage = (teamId: string) => {
  const sentAt = Date.now();

  return runMutator(circleChatClientMutators.send, {
    args: {
      teamId,
      id: createId(),
      eventId: createUlid(sentAt),
      createdAt: sentAt,
      content: textDocument("is the deploy fixed?"),
    },
    ctx: BRUNO_CTX,
  });
};

interface LooseRowsOptions {
  readonly prefix: string;
  readonly teamId: string;
  readonly channel: string;
  readonly firstAt: number;
  readonly count: number;
}

const looseRows = ({ prefix, teamId, channel, firstAt, count }: LooseRowsOptions) =>
  Array.makeBy(
    count,
    (index): ArchiveSeed => ({
      id: `${prefix}_${index}`,
      ts: `${firstAt + index * 60}.000100`,
      text: `${prefix} note ${index}`,
      teamId,
      channel,
    }),
  );

const twoCircleHistory = Effect.fn("test.twoCircleHistory")(function* (
  rows: ReadonlyArray<ArchiveSeed>,
) {
  const db = yield* PrismaService;

  yield* seedChatImport({ teamId: TEAM_ID });

  const group = yield* db.chatImportGroup.create({
    data: {
      importId: CHAT_IMPORT_ID,
      name: "Design",
      emoji: "🎨",
      position: 1,
      confirmed: true,
      teamId: SECOND_TEAM_ID,
      kind: "chat",
    },
    select: { id: true },
  });

  yield* db.chatImportChannel.create({
    data: {
      importId: CHAT_IMPORT_ID,
      sourceChannelId: SECOND_CHANNEL,
      name: "design",
      groupId: group.id,
    },
  });
  yield* db.chatArchiveMessage.createMany({ data: Array.map(rows, (row) => archiveSeed(row)) });
  yield* runCircleToEnd({ teamId: TEAM_ID });
  yield* runCircleToEnd({ teamId: SECOND_TEAM_ID });
});

const messageIdOf = (archiveId: string) =>
  Effect.map(commentIdOf(archiveId), ({ commentId }) => commentId ?? "");

const ENG_LOOSE = { id: "sam_lanes_eng", ts: LOOSE_TS, text: "Lunch?", teamId: TEAM_ID };

const DESIGN_LOOSE = {
  id: "sam_lanes_design",
  ts: DESIGN_TS,
  text: "Who has the latest Figma file?",
  teamId: SECOND_TEAM_ID,
  channel: SECOND_CHANNEL,
};

const importedThreads = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedChatImport({ teamId: TEAM_ID });
  yield* db.chatArchiveMessage.createMany({
    data: Array.flatMap(Array.range(0, 8), (index) => {
      const parentTs = `${THREAD_FIRST_AT + index * 600}.000100`;

      return [
        archiveSeed({
          id: `sam_thread_${index}`,
          ts: parentTs,
          kind: "threadParent",
          text: `Release ${index} is blocked on QA`,
          teamId: TEAM_ID,
        }),
        archiveSeed({
          id: `sam_thread_reply_${index}`,
          ts: `${THREAD_FIRST_AT + index * 600 + 60}.000200`,
          kind: "threadReply",
          authorId: MEMBER_PERSON,
          sourceThreadId: parentTs,
          text: "Looking now",
          teamId: TEAM_ID,
        }),
      ];
    }),
  });
  yield* runCircleToEnd({ teamId: TEAM_ID });

  const threads = yield* Effect.forEach(Array.range(0, 8), (index) =>
    commentIdOf(`sam_thread_${index}`),
  );

  return Array.map(threads, ({ comment }) => comment?.postId ?? "");
});

const savedCards = Effect.map(savedState, (state) => cardsOf(Option.getOrThrow(state), TEAM_ID));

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
    Effect.provide(Layer.mergeAll(ChatImportTestLayer, AnsweringCardModel)),
  );

describe("startStructureBackfill", () => {
  it.effect(
    "queues the backfill once a chat import has written its history",
    () =>
      Effect.gen(function* () {
        const { threadPostId } = yield* importedHistory;

        expect(threadPostId).not.toBe("");
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(false);
        expect(yield* importRow).toMatchObject({
          structureStatus: "queued",
          structureSpentUsd: 0,
          structureMessagesTotal: 3,
          structureMessagesDone: 2,
          structureConversations: 1,
          structureStep: 0,
        });
        expect(yield* structureCalls).toEqual([
          { job: "structure", importId: CHAT_IMPORT_ID, step: 0 },
        ]);
        expect(yield* savedState).toMatchObject({
          _tag: "Some",
          value: {
            circles: [{ teamId: TEAM_ID, week: 0, phase: "place", batch: 0, failures: 0 }],
            weeks: 1,
            cards: [{ teamId: TEAM_ID, postId: threadPostId }],
            wakes: [],
          },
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
        expect(yield* callsFor("bindReferences")).toEqual([]);
        expect(followUps.stories).toEqual([]);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "skips structuring under shadow visibility and still runs every other import pipeline once",
    () =>
      Effect.gen(function* () {
        yield* importedHistory;

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID).pipe(shadowVisibility)).toBe(false);
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID).pipe(shadowVisibility)).toBe(false);
        expect((yield* importRow).structureStatus).toBe("skipped");
        expect(yield* structureCalls).toEqual([]);
        expect(yield* callsFor("bindReferences")).toEqual([
          { job: "bindReferences", importId: CHAT_IMPORT_ID, source: "circle" },
        ]);
        expect(yield* callsFor("historyPromises")).toEqual([
          { job: "historyPromises", importId: CHAT_IMPORT_ID },
        ]);
        expect(yield* statusProposalCalls).toEqual([
          {
            job: "statusProposals",
            teamId: TEAM_ID,
            requestKey: `${TEAM_ID}-chat-import-${CHAT_IMPORT_ID}`,
          },
        ]);
        expect(followUps.memory).toEqual([CHAT_IMPORT_ID]);
        expect(followUps.stories).toEqual([
          { organizationId: REINTERSECT_ORG_ID, importId: CHAT_IMPORT_ID },
        ]);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "runs the import pipelines without status proposals when no chat history came over",
    () =>
      Effect.gen(function* () {
        yield* seedChatImport({ teamId: TEAM_ID });

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(false);
        expect((yield* importRow).structureStatus).toBe("skipped");
        expect(yield* statusProposalCalls).toEqual([]);
        expect(yield* callsFor("bindReferences")).toHaveLength(1);
        expect(yield* callsFor("historyPromises")).toHaveLength(1);
        expect(followUps.memory).toEqual([CHAT_IMPORT_ID]);
        expect(followUps.stories).toHaveLength(1);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "sorts a circle whose whole history is a folded channel, and counts it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({
          teamId: TEAM_ID,
          channels: [{ sourceChannelId: "C_INCIDENT", name: "incident-42", decision: "fold" }],
        });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "sam_fold_1",
              ts: PARENT_TS,
              text: "Database is down",
              channel: "C_INCIDENT",
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "sam_fold_2",
              ts: REPLY_TS,
              authorId: MEMBER_PERSON,
              text: "Failing over now",
              channel: "C_INCIDENT",
              teamId: TEAM_ID,
            }),
          ],
        });
        yield* runCircleToEnd({ teamId: TEAM_ID });

        const { foldedPostId } = yield* db.chatImportChannel.findFirstOrThrow({
          where: { importId: CHAT_IMPORT_ID, sourceChannelId: "C_INCIDENT" },
          select: { foldedPostId: true },
        });
        const postId = foldedPostId ?? "";

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* importRow).toMatchObject({
          structureStatus: "queued",
          structureMessagesTotal: 2,
          structureMessagesDone: 2,
          structureConversations: 1,
        });

        yield* runToEnd;

        expect(yield* importRow).toMatchObject({
          structureStatus: "completed",
          structureMessagesDone: 2,
          structureConversations: 1,
        });
        expect(yield* cardOf(postId)).toEqual({ whereStands: LINE });
        expect(yield* structureCardTasks(postId)).toBeGreaterThan(0);
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "does not queue a thread older than the structure window for a refresh",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "sam_old_parent",
              ts: OLD_PARENT_TS,
              kind: "threadParent",
              text: "Who owns the billing export?",
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "sam_old_reply",
              ts: OLD_REPLY_TS,
              kind: "threadReply",
              authorId: MEMBER_PERSON,
              sourceThreadId: OLD_PARENT_TS,
              text: "I do, it runs nightly",
              teamId: TEAM_ID,
            }),
            archiveSeed({ id: "sam_new_loose", ts: LOOSE_TS, text: "Lunch?", teamId: TEAM_ID }),
          ],
        });
        yield* runCircleToEnd({ teamId: TEAM_ID });

        const old = yield* commentIdOf("sam_old_parent");
        const postId = old.comment?.postId ?? "";

        expect(postId).not.toBe("");
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* importRow).toMatchObject({
          structureMessagesTotal: 1,
          structureMessagesDone: 0,
          structureConversations: 0,
        });
        expect(yield* savedState).toMatchObject({
          _tag: "Some",
          value: { circles: [{ teamId: TEAM_ID }], cards: [] },
        });

        yield* runToEnd;

        expect((yield* importRow).structureStatus).toBe("completed");
      }).pipe(provided),
    { timeout: 120_000 },
  );
});

describe("runStructureStep", () => {
  it.effect(
    "places the loose history, refreshes the imported thread, then finishes without notifying anyone",
    () =>
      Effect.gen(function* () {
        const { messageIds, looseId, threadPostId } = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("stale");
        expect(yield* importRow).toMatchObject({
          structureStatus: "running",
          structureStep: 1,
          structureMessagesDone: 3,
        });
        expect(yield* placeLogs(messageIds)).toEqual([
          expect.objectContaining({
            messageId: looseId,
            requestKey: structureLaneKey(CHAT_IMPORT_ID, { teamId: TEAM_ID, batch: 0 }),
          }),
        ]);

        yield* runToEnd;

        expect(yield* importRow).toMatchObject({
          structureStatus: "completed",
          structureMessagesDone: 3,
        });
        expect((yield* importRow).structureCompletedAt).not.toBeNull();
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);
        expect(yield* cardOf(threadPostId)).toEqual({ whereStands: LINE });
        expect(yield* structureCardTasks(threadPostId)).toBeGreaterThan(0);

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
        const { messageIds } = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* sendLiveMessage(TEAM_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* structureLogs(messageIds)).toEqual([]);
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 2 });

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
        const { messageIds, looseId } = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        const state = Option.getOrThrow(yield* savedState);

        yield* runBackfillPass({
          importId: CHAT_IMPORT_ID,
          teamId: TEAM_ID,
          requestKey: structureLaneKey(CHAT_IMPORT_ID, { teamId: TEAM_ID, batch: 0 }),
          ...weekWindow({ anchorAtMs: state.anchorAtMs, week: 0 }),
        });

        const logged = yield* structureLogs(messageIds);

        expect(Array.map(yield* placeLogs(messageIds), ({ messageId }) => messageId)).toEqual([
          looseId,
        ]);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* structureLogs(messageIds)).toEqual(logged);
        expect((yield* importRow).structureStep).toBe(1);
      }).pipe(provided),
    { timeout: 60_000 },
  );

  it.effect(
    "holds the lanes of a step that failed for good, and never marks messages it did not try",
    () =>
      Effect.gen(function* () {
        const { messageIds, looseId } = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(yield* skipFailedStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe(true);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, batch: 0, failures: 1 });
        expect((yield* importRow).structureStep).toBe(1);

        const [, next] = yield* structureCalls;

        expect(next?.delayMs).toBe(FAILED_STEP_MS);
        expect(yield* skipFailedStructureStep({ importId: CHAT_IMPORT_ID, step: 1 })).toBe(true);
        expect(yield* skipFailedStructureStep({ importId: CHAT_IMPORT_ID, step: 2 })).toBe(true);
        expect(yield* placeLogs(messageIds)).toEqual([]);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, batch: 1, failures: 0 });

        yield* runToEnd;

        const logged = yield* placeLogs(messageIds);

        expect((yield* importRow).structureStatus).toBe("completed");
        expect(logged).toEqual([
          expect.objectContaining({
            messageId: looseId,
            requestKey: structureLaneKey(CHAT_IMPORT_ID, { teamId: TEAM_ID, batch: 1 }),
          }),
        ]);
        expect(Array.map(logged, ({ outcome }) => outcome)).not.toContain("failed");
      }).pipe(provided),
    { timeout: 120_000 },
  );
});

describe("structure lanes", () => {
  it.effect(
    "advances two circles in one step, each under its own request key",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([ENG_LOOSE, DESIGN_LOOSE]);

        const engId = yield* messageIdOf(ENG_LOOSE.id);
        const designId = yield* messageIdOf(DESIGN_LOOSE.id);

        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");

        const logged = yield* placeLogs([engId, designId]);

        expect(logged).toHaveLength(2);
        expect(Array.map(logged, ({ messageId, requestKey }) => [messageId, requestKey])).toEqual(
          expect.arrayContaining([
            [engId, structureLaneKey(CHAT_IMPORT_ID, { teamId: TEAM_ID, batch: 0 })],
            [designId, structureLaneKey(CHAT_IMPORT_ID, { teamId: SECOND_TEAM_ID, batch: 0 })],
          ]),
        );
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 2 });
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, batch: 1 });
        expect(yield* savedCircle(SECOND_TEAM_ID)).toMatchObject({ week: 0, batch: 1 });
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps placing one circle while another has live messages waiting",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([ENG_LOOSE, DESIGN_LOOSE]);

        const engId = yield* messageIdOf(ENG_LOOSE.id);
        const designId = yield* messageIdOf(DESIGN_LOOSE.id);

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* sendLiveMessage(TEAM_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* structureLogs([engId])).toEqual([]);
        expect(yield* placeLogs([designId])).toHaveLength(1);
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 1 });
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, batch: 0 });

        const [, next] = yield* structureCalls;

        expect(next).toEqual({ job: "structure", importId: CHAT_IMPORT_ID, step: 1 });
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps the other circles' progress while one lane fails, then marks only its batch as tried",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([ENG_LOOSE, DESIGN_LOOSE]);

        const engId = yield* messageIdOf(ENG_LOOSE.id);
        const designId = yield* messageIdOf(DESIGN_LOOSE.id);

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        lanes.failing.push(TEAM_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* structureLogs([engId])).toEqual([]);
        expect(yield* placeLogs([designId])).toHaveLength(1);
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 1 });
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ batch: 0, failures: 1 });
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 1 })).toBe("advanced");
        expect(yield* structureLogs([engId])).toEqual([]);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 2 })).toBe("advanced");
        expect(yield* placeLogs([engId])).toEqual([
          expect.objectContaining({
            outcome: "failed",
            requestKey: structureLaneKey(CHAT_IMPORT_ID, { teamId: TEAM_ID, batch: 0 }),
          }),
        ]);
        expect(Array.map(yield* placeLogs([designId]), ({ outcome }) => outcome)).not.toContain(
          "failed",
        );
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, batch: 1, failures: 0 });

        lanes.failing.length = 0;

        yield* runToEnd;

        expect((yield* importRow).structureStatus).toBe("completed");
        expect(yield* placeLogs([engId])).toEqual([expect.objectContaining({ outcome: "failed" })]);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "moves a small circle on to its older weeks while a busy circle is still on its newest week",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([
          ...looseRows({
            prefix: "sam_busy",
            teamId: TEAM_ID,
            channel: CHAT_CHANNEL,
            firstAt: BUSY_FIRST_AT,
            count: 3 * STRUCTURE_PLACE_BATCH + 1,
          }),
          { ...DESIGN_LOOSE, id: "sam_small_new", ts: SMALL_NEW_TS },
          { ...DESIGN_LOOSE, id: "sam_small_old", ts: SMALL_OLD_TS, text: "Brand refresh kickoff" },
        ]);

        const oldId = yield* messageIdOf("sam_small_old");

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* Effect.forEach(
          Array.range(0, 3),
          (step) => runStructureStep({ importId: CHAT_IMPORT_ID, step }),
          { discard: true },
        );

        expect((yield* savedState).pipe(Option.map(({ weeks }) => weeks))).toEqual(Option.some(2));
        expect(yield* placeLogs([oldId])).toHaveLength(1);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, phase: "place", batch: 4 });
        expect((yield* savedCircle(SECOND_TEAM_ID)).week).toBeGreaterThanOrEqual(1);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "refreshes up to eight of a circle's conversations in one step",
    () =>
      Effect.gen(function* () {
        const postIds = yield* importedThreads;

        expect(Array.dedupe(postIds)).toHaveLength(9);
        expect(yield* startStructureBackfill(CHAT_IMPORT_ID)).toBe(true);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, phase: "cards" });
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 1 })).toBe("advanced");

        const refreshed = yield* Effect.filter(postIds, (postId) =>
          Effect.map(structureCardTasks(postId), (tasks) => tasks > 0),
        );

        expect(refreshed).toHaveLength(8);
        expect(yield* savedCards).toHaveLength(1);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 0, phase: "cards" });
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps the conversations that refreshed when one fails, and gives up only the one that keeps failing",
    () =>
      Effect.gen(function* () {
        const postIds = yield* importedThreads;
        const failing = postIds[8] ?? "";

        lanes.failingPosts.push(failing);

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 });

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 1 })).toBe("advanced");
        expect(yield* savedCards).toHaveLength(2);
        expect(yield* savedCards).toContain(failing);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ phase: "cards", failures: 1 });
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 2 })).toBe("advanced");
        expect(yield* savedCards).toEqual([failing]);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ phase: "cards", failures: 2 });
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 3 })).toBe("advanced");
        expect(yield* savedCards).toEqual([]);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ week: 1, failures: 0 });
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "keeps the other circle's progress when one lane crashes, and counts the crash only against that lane",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([ENG_LOOSE, DESIGN_LOOSE]);

        const designId = yield* messageIdOf(DESIGN_LOOSE.id);

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        lanes.crashing.push(TEAM_ID);

        const exit = yield* Effect.exit(runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 }));

        expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
        expect(yield* placeLogs([designId])).toHaveLength(1);
        expect(yield* importRow).toMatchObject({ structureStep: 1, structureMessagesDone: 1 });
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ batch: 0, failures: 1 });
        expect(yield* savedCircle(SECOND_TEAM_ID)).toMatchObject({ batch: 1, failures: 0 });
        expect(Array.map(yield* structureCalls, ({ step }) => step)).toEqual([0, 1]);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("stale");
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "holds every lane without counting a failure when they all fail together",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([ENG_LOOSE, DESIGN_LOOSE]);

        const engId = yield* messageIdOf(ENG_LOOSE.id);
        const designId = yield* messageIdOf(DESIGN_LOOSE.id);

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        lanes.failing.push(TEAM_ID, SECOND_TEAM_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* structureLogs([engId, designId])).toEqual([]);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ batch: 0, failures: 0 });
        expect(yield* savedCircle(SECOND_TEAM_ID)).toMatchObject({ batch: 0, failures: 0 });
        expect(yield* savedState).toMatchObject({ _tag: "Some", value: { outageHolds: 1 } });

        const [, next] = yield* structureCalls;

        expect(next?.delayMs).toBe(FAILED_STEP_MS);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "counts a failure against a circle failing on its own and waits before trying it again",
    () =>
      Effect.gen(function* () {
        const { messageIds, looseId } = yield* importedHistory;

        yield* startStructureBackfill(CHAT_IMPORT_ID);
        lanes.failing.push(TEAM_ID);

        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 0 })).toBe("advanced");
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ batch: 0, failures: 1 });

        const [, next] = yield* structureCalls;

        expect(next?.delayMs).toBe(FAILED_STEP_MS);
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 1 })).toBe("advanced");
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: 2 })).toBe("advanced");
        expect(yield* placeLogs(messageIds)).toEqual([
          expect.objectContaining({ messageId: looseId, outcome: "failed" }),
        ]);
        expect(yield* savedCircle(TEAM_ID)).toMatchObject({ batch: 1, failures: 0 });
      }).pipe(provided),
    { timeout: 120_000 },
  );
});

describe("structure completion", () => {
  it.effect(
    "asks for status proposals, references, promises, memory and Stories exactly once",
    () =>
      Effect.gen(function* () {
        yield* importedHistory;
        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* runToEnd;

        const { structureStep, structureStatus } = yield* importRow;

        expect(structureStatus).toBe("completed");
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: structureStep })).toBe(
          "stale",
        );
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: structureStep - 1 })).toBe(
          "stale",
        );
        expect(yield* callsFor("bindReferences")).toEqual([
          { job: "bindReferences", importId: CHAT_IMPORT_ID, source: "circle" },
        ]);
        expect(yield* callsFor("historyPromises")).toEqual([
          { job: "historyPromises", importId: CHAT_IMPORT_ID },
        ]);
        expect(yield* statusProposalCalls).toEqual([
          {
            job: "statusProposals",
            teamId: TEAM_ID,
            requestKey: `${TEAM_ID}-chat-import-${CHAT_IMPORT_ID}`,
          },
        ]);
        expect(followUps.memory).toEqual([CHAT_IMPORT_ID]);
        expect(followUps.stories).toEqual([
          { organizationId: REINTERSECT_ORG_ID, importId: CHAT_IMPORT_ID },
        ]);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "runs the follow-ups once, only after every circle is done",
    () =>
      Effect.gen(function* () {
        yield* twoCircleHistory([
          ENG_LOOSE,
          ...looseRows({
            prefix: "sam_design",
            teamId: SECOND_TEAM_ID,
            channel: SECOND_CHANNEL,
            firstAt: BUSY_FIRST_AT,
            count: 2 * STRUCTURE_PLACE_BATCH + 5,
          }),
        ]);
        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* Effect.forEach(
          Array.range(0, 2),
          (step) => runStructureStep({ importId: CHAT_IMPORT_ID, step }),
          { discard: true },
        );

        expect((yield* savedCircle(TEAM_ID)).week).toBe(1);
        expect(yield* savedCircle(SECOND_TEAM_ID)).toMatchObject({ week: 0, batch: 3 });
        expect(yield* callsFor("bindReferences")).toEqual([]);
        expect(yield* statusProposalCalls).toEqual([]);
        expect(followUps.memory).toEqual([]);

        yield* runToEnd;

        const { structureStep, structureStatus } = yield* importRow;

        expect(structureStatus).toBe("completed");
        expect(yield* runStructureStep({ importId: CHAT_IMPORT_ID, step: structureStep })).toBe(
          "stale",
        );
        expect(yield* callsFor("bindReferences")).toHaveLength(1);
        expect(yield* callsFor("historyPromises")).toHaveLength(1);
        expect(yield* statusProposalCalls).toHaveLength(2);
        expect(yield* statusProposalCalls).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ teamId: TEAM_ID }),
            expect.objectContaining({ teamId: SECOND_TEAM_ID }),
          ]),
        );
        expect(followUps.memory).toEqual([CHAT_IMPORT_ID]);
        expect(followUps.stories).toHaveLength(1);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "stays complete when one follow-up fails, and still schedules the rest",
    () =>
      Effect.gen(function* () {
        followUps.failMemory = true;

        yield* importedHistory;
        yield* startStructureBackfill(CHAT_IMPORT_ID);
        yield* runToEnd;

        expect((yield* importRow).structureStatus).toBe("completed");
        expect(followUps.memory).toEqual([]);
        expect(yield* callsFor("bindReferences")).toHaveLength(1);
        expect(yield* callsFor("historyPromises")).toHaveLength(1);
        expect(followUps.stories).toHaveLength(1);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "runs the follow-ups again when the first completion attempt crashes, then completes",
    () =>
      Effect.gen(function* () {
        followUps.storyDefects = 1;

        yield* importedHistory;
        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(Exit.isFailure(yield* Effect.exit(runToEnd))).toBe(true);
        expect((yield* importRow).structureStatus).toBe("running");

        yield* runToEnd;

        expect((yield* importRow).structureStatus).toBe("completed");
        expect(followUps.memory).toEqual([CHAT_IMPORT_ID, CHAT_IMPORT_ID]);
        expect(followUps.stories).toEqual([
          { organizationId: REINTERSECT_ORG_ID, importId: CHAT_IMPORT_ID },
        ]);
        expect(yield* callsFor("bindReferences")).toHaveLength(2);
      }).pipe(provided),
    { timeout: 120_000 },
  );

  it.effect(
    "completes without its follow-ups once the last attempt has given up",
    () =>
      Effect.gen(function* () {
        followUps.storyDefects = Number.POSITIVE_INFINITY;

        yield* importedHistory;
        yield* startStructureBackfill(CHAT_IMPORT_ID);

        expect(Exit.isFailure(yield* Effect.exit(runToEnd))).toBe(true);

        const { structureStep } = yield* importRow;

        expect(
          yield* skipFailedStructureStep({ importId: CHAT_IMPORT_ID, step: structureStep }),
        ).toBe(true);
        expect(yield* importRow).toMatchObject({ structureStatus: "completed" });
        expect((yield* importRow).structureCompletedAt).not.toBeNull();
        expect(followUps.stories).toEqual([]);
      }).pipe(provided),
    { timeout: 120_000 },
  );
});
