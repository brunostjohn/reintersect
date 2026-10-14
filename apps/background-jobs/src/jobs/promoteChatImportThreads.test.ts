import type { ScheduleChatImportMemoryOptions } from "#memory/scheduling";
import { describe, expect, it } from "@effect/vitest";
import { type PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Logger, Option, Ref } from "effect";
import { ChatImportServicesTest } from "#chatImport/chat/testFixtures";
import { PROMOTION_THREADS_PER_JOB } from "#chatImport/constants";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { PromoteChatImportThreads } from "#jobs/promoteChatImportThreads";
import { MemoryScheduling } from "#memory/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "slack-import-promote-job";
const THREAD_COUNT = PROMOTION_THREADS_PER_JOB + 1;
const BASE_SECONDS = 1_785_578_400;

const memorySeeds: Array<ScheduleChatImportMemoryOptions> = [];

const MemorySchedulingRecorder = Layer.succeed(MemoryScheduling, {
  ...memorySchedulingNoop,
  scheduleChatImportMemory: (options) =>
    Effect.sync(() => {
      memorySeeds.push(options);
    }),
});

const POISONED_PARENT_ID = "sam_threadParent_03";

const UNREADABLE_ROW = new Error("Unreadable archive row");

const dbsLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(
  dbsLayer,
  ChatImportSchedulingTest,
  MemorySchedulingRecorder,
  ChatImportServicesTest,
);

interface FailingThreadOptions {
  readonly failure: Error;
  readonly operation: "findMany" | "count";
  readonly times?: number;
}

const poisonedAttempts: string[] = [];

const failingThreadLayer = ({
  failure,
  operation,
  times = Number.POSITIVE_INFINITY,
}: FailingThreadOptions) => {
  const failFor = <A>(name: FailingThreadOptions["operation"], args: unknown, run: () => A) => {
    if (name !== operation || !JSON.stringify(args).includes(POISONED_PARENT_ID)) return run();

    poisonedAttempts.push(name);

    return poisonedAttempts.length > times ? run() : Promise.reject(failure);
  };

  return Layer.merge(
    testLayer,
    Layer.fresh(PrismaService.Default).pipe(
      Layer.provide(
        Layer.effect(
          PrismaClientService,
          Effect.map(
            PrismaClientService,
            (client) =>
              client.$extends({
                query: {
                  chatArchiveMessage: {
                    findMany: ({ args, query }) => failFor("findMany", args, () => query(args)),
                    count: ({ args, query }) => failFor("count", args, () => query(args)),
                  },
                },
              }) as unknown as PrismaClient,
          ),
        ),
      ),
      Layer.provide(dbsLayer),
    ),
  );
};

const prismaFailure = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(`Prisma failed with ${code}`, {
    code,
    clientVersion: "test",
  });

const archiveMessage = (index: number, kind: "threadParent" | "threadReply") => {
  const parentTs = `${BASE_SECONDS + index * 100}.000100`;
  const ts = kind === "threadParent" ? parentTs : `${BASE_SECONDS + index * 100 + 10}.000200`;

  return {
    id: `sam_${kind}_${String(index).padStart(2, "0")}`,
    organizationId: REINTERSECT_ORG_ID,
    importId: IMPORT_ID,
    teamId: BRUNO_TEAM_ID,
    sourceChannelId: "C_OPS",
    provider: "slack" as const,
    sourceChannelName: "ops",
    sourceMessageId: ts,
    sourceThreadId: parentTs,
    kind,
    authorId: kind === "threadParent" ? "job-person-guest" : "job-person-member",
    plainText: kind === "threadParent" ? `Question number ${index}` : `Answer ${index}`,
    createdAt: new Date(Number(ts) * 1000),
  };
};

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      messagesStatus: "completed",
      groups: {
        create: [{ name: "Ops", emoji: "🛠️", position: 0, confirmed: true, teamId: BRUNO_TEAM_ID }],
      },
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: "job-person-member",
        importId: IMPORT_ID,
        sourceUserId: "U_BRUNO",
        displayName: "bruno",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
      },
      { id: "job-person-guest", importId: IMPORT_ID, sourceUserId: "U_KAI", displayName: "Kai" },
    ],
  });
  yield* db.chatArchiveMessage.createMany({
    data: Array.flatMap(Array.range(1, THREAD_COUNT), (index) => [
      archiveMessage(index, "threadParent"),
      archiveMessage(index, "threadReply"),
    ]),
  });
});

const calls = Effect.flatMap(ChatImportSchedulingRecorder, (recorder) =>
  Ref.getAndSet(recorder, []),
);

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

describe("PromoteChatImportThreads", () => {
  it.effect("promotes a slice, chains the next one and finishes the import once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      memorySeeds.length = 0;
      yield* seed;
      const { userId } = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });

      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );
      const first = yield* calls;
      const cursor = first.find((call) => call.job === "promote");

      expect(cursor).toEqual({
        job: "promote",
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        afterCreatedAt: new Date(
          (BASE_SECONDS + PROMOTION_THREADS_PER_JOB * 100) * 1000,
        ).toISOString(),
        afterId: "sam_threadParent_25",
      });
      expect(
        Array.filterMap(first, (call) =>
          call.job === "indexConversations" ? Option.some(call.postIds.length) : Option.none(),
        ),
      ).toEqual([PROMOTION_THREADS_PER_JOB]);
      expect(first.filter(({ job }) => job === "summarizePost")).toHaveLength(
        PROMOTION_THREADS_PER_JOB,
      );
      expect(first.find(({ job }) => job === "summarizePost")).toMatchObject({ userId });
      expect(first.filter(({ job }) => job === "recomputeTopCommenters")).toHaveLength(
        PROMOTION_THREADS_PER_JOB,
      );

      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );
      const second = yield* calls;

      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );
      const third = yield* calls;

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { groups: true },
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "import_threads_promoted",
      );

      expect(Array.map(second, ({ job }) => job)).toEqual([
        "indexConversations",
        "summarizePost",
        "recomputeTopCommenters",
        "finalize",
      ]);
      expect(second.find(({ job }) => job === "finalize")).toMatchObject({
        reason: "completed",
        restartKey: "promoted",
      });
      expect(third).toEqual([]);
      expect(imported.memoryStatus).toBe("queued");
      expect(memorySeeds).toEqual([{ importId: IMPORT_ID, unitsDone: 0 }]);
      expect(imported.conversationsPromoted).toBe(THREAD_COUNT);
      expect(imported.groups[0]?.promotionCompletedAt).not.toBeNull();
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        import_id: IMPORT_ID,
        provider: "slack",
        circles: 1,
        threads: THREAD_COUNT,
        replies: THREAD_COUNT,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the memory track when the admin turned memory off", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { includeMemory: false } });
      memorySeeds.length = 0;

      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );

      const cursor = (yield* calls).find((call) => call.job === "promote");

      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.memoryStatus).toBe("skipped");
      expect(memorySeeds).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for the circle's pending folds before finishing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const group = yield* db.chatImportGroup.findFirstOrThrow({ where: { importId: IMPORT_ID } });

      yield* db.chatImportChannel.create({
        data: {
          importId: IMPORT_ID,
          sourceChannelId: "C_INC",
          name: "incident-db",
          decision: "fold",
          groupId: group.id,
        },
      });
      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: "2099-01-01T00:00:00.000Z",
          afterId: "z",
        },
        Option.none(),
      );
      const waiting = yield* db.chatImportGroup.findUniqueOrThrow({ where: { id: group.id } });

      expect(waiting.promotionCompletedAt).toBeNull();
      expect(yield* calls).toEqual([]);

      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID, sourceChannelId: "C_INC" },
        data: { foldSkipReason: "noMessages" },
      });
      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: "2099-01-01T00:00:00.000Z",
          afterId: "z",
          restartKey: "fold-C_INC",
        },
        Option.none(),
      );
      const done = yield* db.chatImportGroup.findUniqueOrThrow({ where: { id: group.id } });

      expect(done.promotionCompletedAt).not.toBeNull();
      expect(Array.map(yield* calls, ({ job }) => job)).toEqual(["finalize"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("finishes once a folded conversation is deleted and never counts folded threads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const group = yield* db.chatImportGroup.findFirstOrThrow({ where: { importId: IMPORT_ID } });
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          id: "folded-incident",
          title: textDocument("Incident db"),
          content: textDocument("db is down"),
          teamId: BRUNO_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
        },
      });

      yield* db.chatImportChannel.create({
        data: {
          importId: IMPORT_ID,
          sourceChannelId: "C_INC",
          name: "incident-db",
          decision: "fold",
          groupId: group.id,
          foldedPostId: post.id,
        },
      });
      yield* db.chatArchiveMessage.createMany({
        data: [
          {
            ...archiveMessage(90, "threadParent"),
            id: "sam_folded_parent",
            sourceChannelId: "C_INC",
            postId: post.id,
            promotedAt: new Date(),
          },
          {
            ...archiveMessage(90, "threadReply"),
            id: "sam_folded_reply",
            sourceChannelId: "C_INC",
            promotedAt: new Date(),
          },
        ],
      });
      yield* db.teamMessageBoardPost.delete({ where: { id: post.id } });

      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );

      const cursor = (yield* calls).find((call) => call.job === "promote");

      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { groups: true },
      });

      expect(imported.groups[0]?.promotionCompletedAt).not.toBeNull();
      expect(imported.conversationsPromoted).toBe(THREAD_COUNT);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a restarted chain on its own keys", () =>
    Effect.gen(function* () {
      yield* seed;
      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, restartKey: "sweep-1" },
        Option.none(),
      );

      const cursor = (yield* calls).find((call) => call.job === "promote");

      expect(cursor).toMatchObject({
        job: "promote",
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        restartKey: "sweep-1",
        afterId: "sam_threadParent_25",
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing once the import is no longer active", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { status: "cancelled", activeOrganizationId: null },
      });
      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );

      const posts = yield* db.chatArchiveMessage.count({
        where: { importId: IMPORT_ID, promotedAt: { not: null } },
      });

      expect(posts).toBe(0);
      expect(yield* calls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("logs a final failure and leaves the chain for the stall sweep", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const logs: CapturedLog[] = [];
      const payload = {
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        afterId: "sam_threadParent_25",
      };

      yield* seed;
      const exit = yield* Effect.exit(
        (
          PromoteChatImportThreads.onFinalFailure?.(
            payload,
            Cause.die("Transaction already closed"),
          ) ?? Effect.void
        ).pipe(Effect.provide(captureLogs(logs))),
      );
      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { groups: true },
      });

      expect(exit).toStrictEqual(Exit.void);
      expect(logs).toEqual([{ level: "WARN", message: [expect.any(String), payload] }]);
      expect(imported).toMatchObject({ status: "active", failedStage: null, failureCode: null });
      expect(imported.groups[0]?.promotionCompletedAt).toBeNull();
      expect(yield* calls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("retries a thread whose transaction keeps timing out, then finishes without it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const logs: CapturedLog[] = [];

      poisonedAttempts.length = 0;
      yield* seed;
      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      ).pipe(Effect.provide(captureLogs(logs)));
      const first = yield* calls;
      const cursor = first.find((call) => call.job === "promote");

      yield* PromoteChatImportThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );
      const second = yield* calls;

      const imported = yield* db.chatImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { groups: true },
      });
      const poisoned = yield* db.chatArchiveMessage.findUniqueOrThrow({
        where: { id: POISONED_PARENT_ID },
      });

      expect(poisonedAttempts).toEqual(["count", "count", "count"]);
      expect(cursor).toMatchObject({ job: "promote", afterId: "sam_threadParent_25" });
      expect(
        Array.filterMap(first, (call) =>
          call.job === "indexConversations" ? Option.some(call.postIds.length) : Option.none(),
        ),
      ).toEqual([PROMOTION_THREADS_PER_JOB - 1]);
      expect(Array.map(second, ({ job }) => job)).toContain("finalize");
      expect(imported.conversationsPromoted).toBe(THREAD_COUNT - 1);
      expect(imported.groups[0]?.promotionCompletedAt).not.toBeNull();
      expect(poisoned).toMatchObject({ promotedAt: null, postId: null });
      expect(Array.filter(logs, ({ level }) => level === "ERROR" || level === "WARN")).toEqual([
        {
          level: "WARN",
          message: [
            expect.any(String),
            {
              importId: IMPORT_ID,
              teamId: BRUNO_TEAM_ID,
              parentId: POISONED_PARENT_ID,
              failures: ["P2028"],
            },
          ],
        },
      ]);
    }).pipe(
      Effect.provide(failingThreadLayer({ failure: prismaFailure("P2028"), operation: "count" })),
    ),
  );

  it.live("promotes a thread once its lock conflict clears on a retry", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      poisonedAttempts.length = 0;
      yield* seed;
      yield* PromoteChatImportThreads.run(
        { importId: IMPORT_ID, teamId: BRUNO_TEAM_ID },
        Option.none(),
      );

      const parent = yield* db.chatArchiveMessage.findUniqueOrThrow({
        where: { id: POISONED_PARENT_ID },
      });

      expect(poisonedAttempts).toEqual(["count", "count"]);
      expect(parent.postId).not.toBeNull();
    }).pipe(
      Effect.provide(
        failingThreadLayer({ failure: prismaFailure("P2034"), operation: "count", times: 1 }),
      ),
    ),
  );

  it.effect("fails the slice on a connection pool timeout so the job retry handles it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const logs: CapturedLog[] = [];

      poisonedAttempts.length = 0;
      yield* seed;
      const exit = yield* Effect.exit(
        PromoteChatImportThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none()),
      ).pipe(Effect.provide(captureLogs(logs)));
      const promoted = yield* db.chatArchiveMessage.count({
        where: { importId: IMPORT_ID, kind: "threadParent", promotedAt: { not: null } },
      });

      expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
        _tag: "PrismaConnectionError",
      });
      expect(poisonedAttempts).toEqual(["findMany"]);
      expect(promoted).toBe(2);
      expect(Array.filter(logs, ({ level }) => level === "ERROR" || level === "WARN")).toEqual([]);
      expect(yield* calls).toEqual([]);
    }).pipe(
      Effect.provide(
        failingThreadLayer({ failure: prismaFailure("P2024"), operation: "findMany" }),
      ),
    ),
  );

  it.effect("fails the slice loudly when a thread hits a defect", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const logs: CapturedLog[] = [];

      poisonedAttempts.length = 0;
      yield* seed;
      const exit = yield* Effect.exit(
        PromoteChatImportThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none()),
      ).pipe(Effect.provide(captureLogs(logs)));
      const poisoned = yield* db.chatArchiveMessage.findUniqueOrThrow({
        where: { id: POISONED_PARENT_ID },
      });

      expect(Exit.isFailure(exit) && Cause.isDie(exit.cause)).toBe(true);
      expect(Exit.isFailure(exit) && Cause.squash(exit.cause)).toMatchObject({
        message: UNREADABLE_ROW.message,
      });
      expect(poisoned).toMatchObject({ promotedAt: null, postId: null });
      expect(Array.filter(logs, ({ level }) => level === "ERROR" || level === "WARN")).toEqual([
        {
          level: "ERROR",
          message: [
            expect.any(String),
            {
              importId: IMPORT_ID,
              teamId: BRUNO_TEAM_ID,
              parentId: POISONED_PARENT_ID,
              failures: ["defect"],
            },
          ],
        },
      ]);
      expect(yield* calls).toEqual([]);
    }).pipe(Effect.provide(failingThreadLayer({ failure: UNREADABLE_ROW, operation: "findMany" }))),
  );
});
