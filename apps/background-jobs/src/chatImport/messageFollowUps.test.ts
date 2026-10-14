import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, Order, TestClock } from "effect";
import { isReadyToFinalize } from "#chatImport/finalize";
import { scheduleImportFollowUps } from "#chatImport/messageFollowUps";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";
import { MemorySchedulerLive } from "#memory/scheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const IMPORT_ID = "chat-import-follow-ups";

const SCHEDULED_AT = new Date("2026-09-21T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(
    Layer.merge(ChatImportSchedulerLive, MemorySchedulerLive),
    BackgroundJobsTestLayer,
  ),
);

const EXPECTED_JOBS = [
  `chat-import-materialize-dms:${IMPORT_ID}-all`,
  `chat-import-scope-emoji:${IMPORT_ID}`,
  `index-chat-archive:${IMPORT_ID}`,
  `seed-chat-import-memory:slack-import-memory-${IMPORT_ID}-0`,
  `chat-import-files:${IMPORT_ID}-0`,
];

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
      messagesStatus: "running",
      private: { create: { tokenEnvelope: "envelope" } },
      groups: {
        create: [
          {
            id: "group-active",
            name: "Active",
            emoji: "💬",
            position: 0,
            confirmed: true,
            teamId: BRUNO_TEAM_ID,
          },
          {
            id: "group-quiet",
            name: "Quiet",
            emoji: "🌙",
            position: 1,
            confirmed: true,
            teamId: AUSTIN_TEAM_ID,
          },
        ],
      },
    },
  });
  yield* db.chatImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, sourceChannelId: "C1", name: "general", groupId: "group-active" },
      {
        importId: IMPORT_ID,
        sourceChannelId: "C2",
        name: "alerts",
        decision: "fold",
        groupId: "group-active",
      },
      {
        importId: IMPORT_ID,
        sourceChannelId: "C3",
        name: "deploys",
        decision: "fold",
        foldSkipReason: "stillLive",
        groupId: "group-active",
      },
    ],
  });
  yield* db.chatArchiveMessage.create({
    data: {
      id: "archive-1",
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      teamId: BRUNO_TEAM_ID,
      sourceChannelId: "C1",
      provider: "slack" as const,
      sourceChannelName: "general",
      sourceMessageId: "1757462400.000100",
      kind: "message",
      plainText: "Deploy is done",
      createdAt: new Date("2026-09-10T00:00:00.000Z"),
    },
  });
});

const scheduledJobKeys = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (jobs) =>
    Array.map(jobs, ({ jobId, idempotencyKey }) => `${jobId}:${idempotencyKey}`),
  ),
);

const loadImport = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

describe("scheduleImportFollowUps", () => {
  it.effect.each(["slack", "discord"] as const)(
    "%s schedules archive follow-ups without creating posts and records when it did",
    (provider) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed;
        yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { provider } });
        yield* TestClock.setTime(SCHEDULED_AT.getTime());

        const result = yield* scheduleImportFollowUps({ importId: IMPORT_ID });
        const groups = yield* db.chatImportGroup.findMany({
          where: { importId: IMPORT_ID },
          orderBy: { position: "asc" },
          select: { id: true, promotionCompletedAt: true },
        });

        expect(result).toEqual({ circles: 1 });
        expect(yield* scheduledJobKeys).toEqual(EXPECTED_JOBS);
        expect(groups).toEqual([
          { id: "group-active", promotionCompletedAt: SCHEDULED_AT },
          { id: "group-quiet", promotionCompletedAt: SCHEDULED_AT },
        ]);
        expect(yield* loadImport).toMatchObject({
          filesStatus: "running",
          memoryStatus: "queued",
          followUpsScheduledAt: SCHEDULED_AT,
        });
        expect(
          yield* db.chatArchiveMessage.findUniqueOrThrow({ where: { id: "archive-1" } }),
        ).toMatchObject({
          teamId: BRUNO_TEAM_ID,
          postId: null,
          promotedAt: null,
        });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "writes only what an import wrote before chat circles while it is in archive mode",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed;
        yield* TestClock.setTime(SCHEDULED_AT.getTime());
        yield* scheduleImportFollowUps({ importId: IMPORT_ID });

        const keys = yield* scheduledJobKeys;

        expect(keys).toEqual(EXPECTED_JOBS);
        expect(
          Array.filter(keys, (key) =>
            /^(promote-chat-import-threads|chat-import-fold|chat-import-structure):/u.test(key),
          ),
        ).toEqual([]);
        expect(yield* loadImport).toMatchObject({
          historyMode: "archive",
          chatMessagesMaterialized: 0,
          structureStatus: "idle",
          structureMessagesTotal: 0,
        });
        expect(
          yield* db.teamMessageBoardPostComment.count({
            where: { chatArchiveMessage: { importId: IMPORT_ID } },
          }),
        ).toBe(0);
        expect(
          yield* db.chatArchiveMessage.count({
            where: { importId: IMPORT_ID, materializedAt: { not: null } },
          }),
        ).toBe(0);
        expect(
          yield* db.chatImportGroup.count({ where: { importId: IMPORT_ID, kind: { not: null } } }),
        ).toBe(0);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "starts each circle's chain in chat mode and folds only into conversations-only circles",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seed;
        yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { historyMode: "chat" } });
        yield* db.team.update({ where: { id: AUSTIN_TEAM_ID }, data: { kind: "posts" } });
        yield* db.chatImportChannel.create({
          data: {
            importId: IMPORT_ID,
            sourceChannelId: "C4",
            name: "incident-7",
            decision: "fold",
            groupId: "group-quiet",
          },
        });
        yield* db.chatArchiveMessage.create({
          data: {
            id: "archive-2",
            organizationId: REINTERSECT_ORG_ID,
            importId: IMPORT_ID,
            teamId: AUSTIN_TEAM_ID,
            sourceChannelId: "C4",
            provider: "slack" as const,
            sourceChannelName: "incident-7",
            sourceMessageId: "1757462500.000100",
            kind: "message",
            plainText: "Database is down",
            createdAt: new Date("2026-09-10T00:02:00.000Z"),
          },
        });
        yield* TestClock.setTime(SCHEDULED_AT.getTime());

        const result = yield* scheduleImportFollowUps({ importId: IMPORT_ID });
        const keys = yield* scheduledJobKeys;

        expect(result).toEqual({ circles: 2 });
        expect(Array.sort(keys, Order.string)).toEqual(
          Array.sort(
            [
              `chat-import-materialize-dms:${IMPORT_ID}-all`,
              `chat-import-scope-emoji:${IMPORT_ID}`,
              `chat-import-fold:${IMPORT_ID}-fold-C4`,
              `promote-chat-import-threads:${IMPORT_ID}-${BRUNO_TEAM_ID}`,
              `promote-chat-import-threads:${IMPORT_ID}-${AUSTIN_TEAM_ID}`,
              `chat-import-files:${IMPORT_ID}-0`,
            ],
            Order.string,
          ),
        );
        expect(yield* loadImport).toMatchObject({
          memoryStatus: "idle",
          followUpsScheduledAt: SCHEDULED_AT,
        });
        expect(
          yield* db.chatImportGroup.count({
            where: { importId: IMPORT_ID, promotionCompletedAt: { not: null } },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("finalizes classified archives after their groups are marked complete", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const scheduling = yield* ChatImportScheduling;

      yield* seed;
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: {
          messagesStatus: "completed",
          snapshotStatus: "completed",
          proposalStatus: "completed",
          extrasStatus: "completed",
          includeMemory: false,
        },
      });
      yield* db.chatImportPrivate.update({
        where: { importId: IMPORT_ID },
        data: { tokenEnvelope: null },
      });
      yield* scheduleImportFollowUps({ importId: IMPORT_ID }).pipe(
        Effect.provideService(ChatImportScheduling, {
          ...scheduling,
          finalize: (options) =>
            Effect.gen(function* () {
              const ready = yield* isReadyToFinalize(
                yield* loadImport.pipe(Effect.provideService(PrismaService, db), Effect.orDie),
              ).pipe(Effect.provideService(PrismaService, db), Effect.orDie);
              expect(ready).toBe(options.restartKey === "archive-follow-ups");
              yield* scheduling.finalize(options);
            }),
        }),
      );
      expect(yield* scheduledJobKeys).toContain(
        `chat-import-finalize:${IMPORT_ID}-completed-archive-follow-ups`,
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-runs after a partial failure with the same job keys", () =>
    Effect.gen(function* () {
      const scheduling = yield* ChatImportScheduling;

      yield* seed;
      yield* TestClock.setTime(SCHEDULED_AT.getTime());

      const failed = yield* scheduleImportFollowUps({ importId: IMPORT_ID }).pipe(
        Effect.provideService(ChatImportScheduling, {
          ...scheduling,
          scopeEmoji: () =>
            Effect.fail(
              new AddJobError({
                jobId: "chat-import-scope-emoji",
                originalError: Option.none(),
              }),
            ),
        }),
        Effect.exit,
      );

      expect(Exit.isFailure(failed)).toBe(true);
      expect(yield* scheduledJobKeys).toEqual(EXPECTED_JOBS.slice(0, 1));
      expect(yield* loadImport).toMatchObject({ filesStatus: "idle", followUpsScheduledAt: null });

      yield* scheduleImportFollowUps({ importId: IMPORT_ID });

      const keys = yield* scheduledJobKeys;

      expect(keys).toEqual([...EXPECTED_JOBS.slice(0, 1), ...EXPECTED_JOBS]);
      expect(Array.dedupe(keys)).toEqual(EXPECTED_JOBS);
      expect(yield* loadImport).toMatchObject({
        filesStatus: "running",
        followUpsScheduledAt: SCHEDULED_AT,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
