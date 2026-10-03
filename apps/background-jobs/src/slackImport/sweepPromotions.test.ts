import type { SlackImportScheduledCall } from "#slackImport/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Layer, Option, Ref } from "effect";
import { SlackImportSchedulerLive } from "#slackImport/scheduler";
import { SlackImportSchedulingRecorder, SlackImportSchedulingTest } from "#slackImport/scheduling";
import { PROMOTION_RESTART_BUDGET, restartStalledPromotions } from "#slackImport/sweepPromotions";
import { sweepTick } from "#slackImport/sweepTick";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/index";

const IMPORT_ID = "slack-import-promotion-sweep";
const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const TICK = sweepTick(NOW);
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), SlackImportSchedulingTest);

const liveSchedulerLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.provideMerge(SlackImportSchedulerLive, BackgroundJobsTestLayer),
);

const circleTeamId = (index: number) => `team-sweep-${String(index).padStart(3, "0")}`;

interface SeedOptions {
  readonly circles: number;
  readonly followUpsScheduledAt: Date | null;
}

const seedImport = Effect.fn("test.seedPromotionSweep")(function* ({
  circles,
  followUpsScheduledAt,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.slackImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      source: "export",
      messagesStatus: "completed",
      followUpsScheduledAt,
      updatedAt: minutesAgo(5),
    },
  });
  yield* db.team.createMany({
    data: Array.makeBy(circles, (index) => ({
      id: circleTeamId(index),
      name: `Circle ${index}`,
      emoji: "💬",
      slug: `circle-${index}`,
      orgId: REINTERSECT_ORG_ID,
    })),
  });
  yield* db.slackImportGroup.createMany({
    data: Array.makeBy(circles, (index) => ({
      id: `group-sweep-${String(index).padStart(3, "0")}`,
      importId: IMPORT_ID,
      name: `Circle ${index}`,
      emoji: "💬",
      position: index,
      confirmed: true,
      teamId: circleTeamId(index),
      updatedAt: minutesAgo(120),
    })),
  });
});

const archiveMessage = (teamIndex: number, promotedAt: Date | null) => ({
  id: `sam_promotion_${teamIndex}`,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: circleTeamId(teamIndex),
  slackChannelId: `C${teamIndex}`,
  slackChannelName: `channel-${teamIndex}`,
  ts: `${teamIndex}.1`,
  kind: "threadParent" as const,
  plainText: "Thread",
  createdAt: minutesAgo(600),
  importedAt: minutesAgo(120),
  promotedAt,
});

const restartedTeams = (calls: ReadonlyArray<SlackImportScheduledCall>) =>
  Array.filterMap(calls, (call) =>
    call.job === "promote" ? Option.some(call.teamId) : Option.none(),
  );

describe("restartStalledPromotions", () => {
  it.effect("restarts the unfinished circles of an import whose promotion stopped", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seedImport({ circles: 4, followUpsScheduledAt: minutesAgo(90) });
      yield* db.slackImportGroup.update({
        where: { id: "group-sweep-002" },
        data: { promotionCompletedAt: minutesAgo(60), updatedAt: minutesAgo(60) },
      });
      yield* db.slackImportGroup.update({
        where: { id: "group-sweep-003" },
        data: { confirmed: false, updatedAt: minutesAgo(60) },
      });
      yield* db.slackArchiveMessage.create({ data: archiveMessage(0, minutesAgo(45)) });

      const restarted = yield* restartStalledPromotions(TICK);

      expect(restarted).toBe(2);
      expect(yield* Ref.get(recorder)).toEqual([
        {
          job: "promote",
          importId: IMPORT_ID,
          teamId: circleTeamId(0),
          restartKey: TICK.restartKey,
        },
        {
          job: "promote",
          importId: IMPORT_ID,
          teamId: circleTeamId(1),
          restartKey: TICK.restartKey,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves queued circles alone while the import is still promoting", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seedImport({ circles: 3, followUpsScheduledAt: minutesAgo(90) });
      yield* db.slackArchiveMessage.createMany({
        data: [archiveMessage(0, minutesAgo(10)), archiveMessage(1, null)],
      });

      expect(yield* restartStalledPromotions(TICK)).toBe(0);
      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits for the follow-ups to queue the first chains", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* SlackImportSchedulingRecorder;

      yield* seedImport({ circles: 1, followUpsScheduledAt: null });
      yield* restartStalledPromotions(TICK);
      yield* db.slackImport.update({
        where: { id: IMPORT_ID },
        data: { followUpsScheduledAt: minutesAgo(10), updatedAt: minutesAgo(5) },
      });
      yield* restartStalledPromotions(TICK);

      expect(yield* Ref.get(recorder)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keys restarts by the hour so a rerun within the hour dedupes", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      yield* seedImport({ circles: 1, followUpsScheduledAt: minutesAgo(90) });
      yield* restartStalledPromotions(TICK);
      yield* restartStalledPromotions(sweepTick(NOW + 20 * 60_000));
      yield* restartStalledPromotions(sweepTick(NOW + 60 * 60_000));

      const keys = Array.map(yield* jobs.getScheduledJobs, ({ idempotencyKey }) => idempotencyKey);

      expect(keys).toEqual([
        `${IMPORT_ID}-${circleTeamId(0)}-${TICK.restartKey}`,
        `${IMPORT_ID}-${circleTeamId(0)}-${TICK.restartKey}`,
        `${IMPORT_ID}-${circleTeamId(0)}-${sweepTick(NOW + 60 * 60_000).restartKey}`,
      ]);
    }).pipe(Effect.provide(liveSchedulerLayer)),
  );

  it.effect("rotates through every stalled circle across sweeps within the budget", () =>
    Effect.gen(function* () {
      const recorder = yield* SlackImportSchedulingRecorder;

      const circles = PROMOTION_RESTART_BUDGET + 20;

      yield* seedImport({ circles, followUpsScheduledAt: minutesAgo(90) });

      const first = yield* restartStalledPromotions(TICK);
      const firstTeams = restartedTeams(yield* Ref.getAndSet(recorder, []));
      const second = yield* restartStalledPromotions(sweepTick(NOW + 60 * 60_000));
      const secondTeams = restartedTeams(yield* Ref.get(recorder));

      expect(first).toBe(PROMOTION_RESTART_BUDGET);
      expect(second).toBe(PROMOTION_RESTART_BUDGET);
      expect(firstTeams).toEqual(Array.makeBy(PROMOTION_RESTART_BUDGET, circleTeamId));
      expect(Array.take(secondTeams, 20)).toEqual(
        Array.makeBy(20, (index) => circleTeamId(PROMOTION_RESTART_BUDGET + index)),
      );
      expect(HashSet.size(HashSet.fromIterable([...firstTeams, ...secondTeams]))).toBe(circles);
    }).pipe(Effect.provide(testLayer)),
  );
});
