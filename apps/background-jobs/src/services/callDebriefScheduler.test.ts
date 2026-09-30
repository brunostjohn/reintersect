import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { CallDebriefSchedulerLive } from "#services/callDebriefScheduler";
import { CallDebriefScheduling } from "#services/callDebriefScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = CallDebriefSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("CallDebriefSchedulerLive", () => {
  it.effect("schedules one debrief per call and transcript version", () =>
    Effect.gen(function* () {
      const scheduler = yield* CallDebriefScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleCallDebrief({ callId: "call-1", transcriptVersion: 2 });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "write-call-debrief",
          payload: { callId: "call-1" },
          idempotencyKey: "call-debrief-call-1-v2",
          options: {
            attempts: 2,
            backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
          },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
