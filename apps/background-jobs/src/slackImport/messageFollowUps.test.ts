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
import { AddJobError } from "#exports/errors/index";
import { scheduleImportFollowUps } from "#slackImport/messageFollowUps";
import { SlackImportSchedulerLive } from "#slackImport/scheduler";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const IMPORT_ID = "slack-import-follow-ups";

const SCHEDULED_AT = new Date("2026-09-21T12:00:00.000Z");

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(SlackImportSchedulerLive, BackgroundJobsTestLayer),
);

const EXPECTED_JOBS = [
  `slack-import-fold:${IMPORT_ID}-fold-C2`,
  `promote-slack-threads:${IMPORT_ID}-${BRUNO_TEAM_ID}`,
  `slack-import-materialize-dms:${IMPORT_ID}-all`,
  `slack-import-scope-emoji:${IMPORT_ID}`,
  `index-slack-archive:${IMPORT_ID}`,
  `slack-import-files:${IMPORT_ID}-0`,
];

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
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
  yield* db.slackImportChannel.createMany({
    data: [
      { importId: IMPORT_ID, slackChannelId: "C1", name: "general", groupId: "group-active" },
      {
        importId: IMPORT_ID,
        slackChannelId: "C2",
        name: "alerts",
        decision: "fold",
        groupId: "group-active",
      },
      {
        importId: IMPORT_ID,
        slackChannelId: "C3",
        name: "deploys",
        decision: "fold",
        foldSkipReason: "stillLive",
        groupId: "group-active",
      },
    ],
  });
  yield* db.slackArchiveMessage.create({
    data: {
      id: "archive-1",
      organizationId: REINTERSECT_ORG_ID,
      importId: IMPORT_ID,
      teamId: BRUNO_TEAM_ID,
      slackChannelId: "C1",
      slackChannelName: "general",
      ts: "1757462400.000100",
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
  db.slackImport.findUniqueOrThrow({ where: { id: IMPORT_ID } }),
);

describe("scheduleImportFollowUps", () => {
  it.effect("schedules every follow-up from database state and records when it did", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* TestClock.setTime(SCHEDULED_AT.getTime());

      const result = yield* scheduleImportFollowUps({ importId: IMPORT_ID });
      const groups = yield* db.slackImportGroup.findMany({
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
      const scheduling = yield* SlackImportScheduling;

      yield* seed;
      yield* TestClock.setTime(SCHEDULED_AT.getTime());

      const failed = yield* scheduleImportFollowUps({ importId: IMPORT_ID }).pipe(
        Effect.provideService(SlackImportScheduling, {
          ...scheduling,
          promote: () =>
            Effect.fail(
              new AddJobError({ jobId: "promote-slack-threads", originalError: Option.none() }),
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
