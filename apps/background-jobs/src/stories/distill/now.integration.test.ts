import type { DistillPassReport } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, DateTime, Duration, Effect, Layer, TestClock } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedStory } from "#stories/assign/testFixtures";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { NOTHING_APPLIED } from "#stories/write/apply";
import { block, NOW, titleBlock } from "#stories/write/testFixtures";
import { StoryPass } from "#stories/write/types";
import { refreshStaleNow } from "./now.ts";

const NowTestLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), StorySchedulingTestLayer);

const writeJobs = scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload);

const BLOCKS = [
  titleBlock,
  block("n1", { region: "now", sentences: [{ text: "The beta ships Friday.", cites: ["a1"] }] }),
];

const report: DistillPassReport = {
  pass: StoryPass.Audience(),
  before: BLOCKS,
  after: BLOCKS,
  applied: NOTHING_APPLIED,
  erasFolded: 0,
  citationsRemoved: 0,
  costUsd: null,
  lastActivityAt: DateTime.subtractDuration(NOW, Duration.days(2)),
};

const seedNow = (storyId: string, daysAgo: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const writtenAt = DateTime.toDateUtc(DateTime.subtractDuration(NOW, Duration.days(daysAgo)));

    yield* seedStory(storyId);
    yield* db.storyBlockOrigin.create({
      data: {
        storyId,
        blockId: "n1",
        createdByKind: "agent",
        owner: "writer",
        lastAgentEditAt: writtenAt,
        createdAt: writtenAt,
      },
    });
  });

describe("refreshStaleNow", () => {
  it.effect(
    "asks the writer for a correction when Now sat still for 14 days while its sources moved",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(DateTime.toEpochMillis(NOW));
        yield* seedNow("distill-now-stale", 20);

        const check = yield* refreshStaleNow({ storyId: "distill-now-stale", report });

        expect(check).toStrictEqual({ overBudget: false, stale: true, cleaned: false });
        expect(yield* writeJobs).toStrictEqual([
          expect.objectContaining({
            payload: {
              storyId: "distill-now-stale",
              reason: "correction",
              urgency: "urgent",
              deadlineAt: DateTime.toEpochMillis(NOW),
              refreshCause: "staleNow",
            },
          }),
        ]);
      }).pipe(Effect.provide(NowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks once for a stale Now and asks again only after the story moved",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(DateTime.toEpochMillis(NOW));
        yield* seedNow("distill-now-repeat", 20);

        yield* refreshStaleNow({ storyId: "distill-now-repeat", report });
        yield* TestClock.adjust(Duration.days(1));
        yield* refreshStaleNow({ storyId: "distill-now-repeat", report });

        expect(yield* writeJobs).toHaveLength(1);

        yield* refreshStaleNow({
          storyId: "distill-now-repeat",
          report: { ...report, lastActivityAt: DateTime.subtractDuration(NOW, Duration.hours(1)) },
        });

        expect(Array.map(yield* writeJobs, ({ payload }) => payload.refreshCause)).toStrictEqual([
          "staleNow",
          "staleNow",
        ]);
      }).pipe(Effect.provide(NowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for nothing when Now changed recently",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(DateTime.toEpochMillis(NOW));
        yield* seedNow("distill-now-fresh", 3);

        const check = yield* refreshStaleNow({ storyId: "distill-now-fresh", report });

        expect(check).toStrictEqual({ overBudget: false, stale: false, cleaned: false });
        expect(yield* writeJobs).toStrictEqual([]);
      }).pipe(Effect.provide(NowTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
