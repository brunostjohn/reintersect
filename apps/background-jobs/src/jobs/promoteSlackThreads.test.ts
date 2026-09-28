import type { ScheduleSlackImportMemoryOptions } from "#memory/scheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { PromoteSlackThreads } from "#jobs/promoteSlackThreads";
import { MemoryScheduling } from "#memory/scheduling";
import { PROMOTION_THREADS_PER_JOB } from "#slackImport/constants";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

const IMPORT_ID = "slack-import-promote-job";
const THREAD_COUNT = PROMOTION_THREADS_PER_JOB + 1;
const BASE_SECONDS = 1_785_578_400;

const memorySeeds: Array<ScheduleSlackImportMemoryOptions> = [];

const MemorySchedulingRecorder = Layer.succeed(MemoryScheduling, {
  ...memorySchedulingNoop,
  scheduleSlackImportMemory: (options) =>
    Effect.sync(() => {
      memorySeeds.push(options);
    }),
});

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  SlackImportSchedulingTest,
  MemorySchedulingRecorder,
);

const archiveMessage = (index: number, kind: "threadParent" | "threadReply") => {
  const parentTs = `${BASE_SECONDS + index * 100}.000100`;
  const ts = kind === "threadParent" ? parentTs : `${BASE_SECONDS + index * 100 + 10}.000200`;

  return {
    id: `sam_${kind}_${String(index).padStart(2, "0")}`,
    organizationId: REINTERSECT_ORG_ID,
    importId: IMPORT_ID,
    teamId: BRUNO_TEAM_ID,
    slackChannelId: "C_OPS",
    slackChannelName: "ops",
    ts,
    threadTs: parentTs,
    kind,
    authorId: kind === "threadParent" ? "job-person-guest" : "job-person-member",
    plainText: kind === "threadParent" ? `Question number ${index}` : `Answer ${index}`,
    createdAt: new Date(Number(ts) * 1000),
  };
};

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
      messagesStatus: "completed",
      groups: {
        create: [{ name: "Ops", emoji: "🛠️", position: 0, confirmed: true, teamId: BRUNO_TEAM_ID }],
      },
    },
  });
  yield* db.slackImportPerson.createMany({
    data: [
      {
        id: "job-person-member",
        importId: IMPORT_ID,
        slackUserId: "U_BRUNO",
        displayName: "bruno",
        matchedMemberId: BRUNO_MEMBER_ID,
        inviteDecision: "existing",
      },
      { id: "job-person-guest", importId: IMPORT_ID, slackUserId: "U_KAI", displayName: "Kai" },
    ],
  });
  yield* db.slackArchiveMessage.createMany({
    data: Array.flatMap(Array.range(1, THREAD_COUNT), (index) => [
      archiveMessage(index, "threadParent"),
      archiveMessage(index, "threadReply"),
    ]),
  });
});

const calls = Effect.flatMap(SlackImportSchedulingRecorder, (recorder) =>
  Ref.getAndSet(recorder, []),
);

describe("PromoteSlackThreads", () => {
  it.effect("promotes a slice, chains the next one and finishes the import once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      memorySeeds.length = 0;
      yield* seed;
      const { userId } = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });

      yield* PromoteSlackThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none());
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

      yield* PromoteSlackThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );
      const second = yield* calls;

      yield* PromoteSlackThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none());
      const third = yield* calls;

      const imported = yield* db.slackImport.findUniqueOrThrow({
        where: { id: IMPORT_ID },
        include: { groups: true },
      });
      const events = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "slack_import_threads_promoted",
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
      yield* db.slackImport.update({ where: { id: IMPORT_ID }, data: { includeMemory: false } });
      memorySeeds.length = 0;

      yield* PromoteSlackThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none());

      const cursor = (yield* calls).find((call) => call.job === "promote");

      yield* PromoteSlackThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );

      const imported = yield* db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(imported.memoryStatus).toBe("skipped");
      expect(memorySeeds).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for the circle's pending folds before finishing", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const group = yield* db.slackImportGroup.findFirstOrThrow({ where: { importId: IMPORT_ID } });

      yield* db.slackImportChannel.create({
        data: {
          importId: IMPORT_ID,
          slackChannelId: "C_INC",
          name: "incident-db",
          decision: "fold",
          groupId: group.id,
        },
      });
      yield* PromoteSlackThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: "2099-01-01T00:00:00.000Z",
          afterId: "z",
        },
        Option.none(),
      );
      const waiting = yield* db.slackImportGroup.findUniqueOrThrow({ where: { id: group.id } });

      expect(waiting.promotionCompletedAt).toBeNull();
      expect(yield* calls).toEqual([]);

      yield* db.slackImportChannel.updateMany({
        where: { importId: IMPORT_ID, slackChannelId: "C_INC" },
        data: { foldSkipReason: "noMessages" },
      });
      yield* PromoteSlackThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: "2099-01-01T00:00:00.000Z",
          afterId: "z",
          restartKey: "fold-C_INC",
        },
        Option.none(),
      );
      const done = yield* db.slackImportGroup.findUniqueOrThrow({ where: { id: group.id } });

      expect(done.promotionCompletedAt).not.toBeNull();
      expect(Array.map(yield* calls, ({ job }) => job)).toEqual(["finalize"]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("finishes once a folded conversation is deleted and never counts folded threads", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const group = yield* db.slackImportGroup.findFirstOrThrow({ where: { importId: IMPORT_ID } });
      const post = yield* db.teamMessageBoardPost.create({
        data: {
          id: "folded-incident",
          title: textDocument("Incident db"),
          content: textDocument("db is down"),
          teamId: BRUNO_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
        },
      });

      yield* db.slackImportChannel.create({
        data: {
          importId: IMPORT_ID,
          slackChannelId: "C_INC",
          name: "incident-db",
          decision: "fold",
          groupId: group.id,
          foldedPostId: post.id,
        },
      });
      yield* db.slackArchiveMessage.createMany({
        data: [
          {
            ...archiveMessage(90, "threadParent"),
            id: "sam_folded_parent",
            slackChannelId: "C_INC",
            postId: post.id,
            promotedAt: new Date(),
          },
          {
            ...archiveMessage(90, "threadReply"),
            id: "sam_folded_reply",
            slackChannelId: "C_INC",
            promotedAt: new Date(),
          },
        ],
      });
      yield* db.teamMessageBoardPost.delete({ where: { id: post.id } });

      yield* PromoteSlackThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none());

      const cursor = (yield* calls).find((call) => call.job === "promote");

      yield* PromoteSlackThreads.run(
        {
          importId: IMPORT_ID,
          teamId: BRUNO_TEAM_ID,
          afterCreatedAt: cursor?.job === "promote" ? cursor.afterCreatedAt : undefined,
          afterId: cursor?.job === "promote" ? cursor.afterId : undefined,
        },
        Option.none(),
      );

      const imported = yield* db.slackImport.findUniqueOrThrow({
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
      yield* PromoteSlackThreads.run(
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
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { status: "cancelled", activeOrganizationId: null },
      });
      yield* PromoteSlackThreads.run({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID }, Option.none());

      const posts = yield* db.slackArchiveMessage.count({
        where: { importId: IMPORT_ID, promotedAt: { not: null } },
      });

      expect(posts).toBe(0);
      expect(yield* calls).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
