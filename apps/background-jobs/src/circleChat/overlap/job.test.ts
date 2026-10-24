import { describe, expect, it } from "@effect/vitest";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { Array, Duration, Effect, Layer, TestClock } from "effect";
import { StructuringSchedulingLive } from "#circleChat/jobs/scheduler";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { FIND_CONVERSATION_OVERLAP_JOB, overlapFindKey } from "./job.ts";
import { OVERLAP_NOW } from "./testFixtures.ts";

const SchedulingLayer = StructuringSchedulingLive.pipe(
  Layer.provideMerge(Layer.merge(BackgroundJobsTestLayer, RedisTestLayer)),
);

describe("overlapFindKey", () => {
  it("keeps one key per post for each half hour", () => {
    const start = Date.parse("2031-03-04T12:00:00.000Z");

    expect(overlapFindKey("post", start)).toBe(overlapFindKey("post", start + 29 * 60_000));
    expect(overlapFindKey("post", start)).not.toBe(overlapFindKey("post", start + 30 * 60_000));
    expect(overlapFindKey("post", start)).not.toBe(overlapFindKey("other", start));
  });
});

describe("StructuringScheduling.findOverlap", () => {
  it.effect("enqueues the overlap pass 2 minutes out, keyed to the post and half hour", () =>
    Effect.gen(function* () {
      const scheduling = yield* StructuringScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* TestClock.setTime(OVERLAP_NOW);
      yield* scheduling.findOverlap({ teamId: "circle", postId: "post" });

      const scheduled = Array.filter(
        yield* jobs.getScheduledJobs,
        ({ jobId }) => jobId === FIND_CONVERSATION_OVERLAP_JOB,
      );

      expect(scheduled).toMatchObject([
        {
          payload: { teamId: "circle", postId: "post" },
          idempotencyKey: overlapFindKey("post", OVERLAP_NOW),
          options: { delay: Duration.toMillis(Duration.minutes(2)), attempts: 2 },
        },
      ]);
    }).pipe(Effect.provide(SchedulingLayer)),
  );
});
