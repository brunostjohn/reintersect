import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AUSTIN_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Exit, Layer, Option, TestClock } from "effect";
import { scheduleImportFollowUps } from "#chatImport/messageFollowUps";
import { ChatImportSchedulerLive } from "#chatImport/scheduler";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { AddJobError } from "#exports/errors/index";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const IMPORT_ID = "chat-import-follow-ups";

const SCHEDULED_AT = new Date("2026-09-21T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(ChatImportSchedulerLive, BackgroundJobsTestLayer),
);

const EXPECTED_JOBS = [
  `chat-import-fold:${IMPORT_ID}-fold-C2`,
  `promote-chat-import-threads:${IMPORT_ID}-${BRUNO_TEAM_ID}`,
  `chat-import-materialize-dms:${IMPORT_ID}-all`,
  `chat-import-scope-emoji:${IMPORT_ID}`,
  `index-chat-archive:${IMPORT_ID}`,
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
  it.effect("schedules every follow-up from database state and records when it did", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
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
        { id: "group-active", promotionCompletedAt: null },
        { id: "group-quiet", promotionCompletedAt: SCHEDULED_AT },
      ]);
      expect(yield* loadImport).toMatchObject({
        filesStatus: "running",
        followUpsScheduledAt: SCHEDULED_AT,
      });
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
          promote: () =>
            Effect.fail(
              new AddJobError({
                jobId: "promote-chat-import-threads",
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
