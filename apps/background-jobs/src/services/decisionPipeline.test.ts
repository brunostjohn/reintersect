import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect, Layer } from "effect";
import { DecisionPipelineScheduler, DecisionPipelineSchedulerLive } from "./decisionPipeline";

describe("DecisionPipelineScheduler", () => {
  const TestLayer = DecisionPipelineSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

  it.effect("queues idempotent stage handoffs with BullMQ retry policy", () =>
    Effect.gen(function* () {
      const scheduler = yield* DecisionPipelineScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleExtraction("run-1");
      yield* scheduler.scheduleComposition("run-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "extract-post-decision",
          payload: { decisionRunId: "run-1" },
          idempotencyKey: "run-1-extract",
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          },
        },
        {
          jobId: "compose-post-decision",
          payload: { decisionRunId: "run-1" },
          idempotencyKey: "run-1-compose",
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
