import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Duration, Effect, Layer, Option } from "effect";
import { CircleAgentCheckBackSchedulerLive } from "./checkBackScheduler";
import {
  CircleAgentCheckBackScheduling,
  checkBackIdFromSourceKey,
  circleAgentCheckBackSourceKey,
} from "./checkBackTypes";
import { CIRCLE_AGENT_THREAD_RETRY_DELAY } from "./threadLock";

describe("CircleAgentCheckBackScheduling", () => {
  const TestLayer = CircleAgentCheckBackSchedulerLive.pipe(
    Layer.provideMerge(BackgroundJobsTestLayer),
  );

  it.effect("delays the check back job until it is due, keyed by its row", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentCheckBackScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCheckBack({
        checkBackId: "check-back-1",
        delay: Duration.hours(3),
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "circle-agent-check-back",
          payload: { checkBackId: "check-back-1" },
          idempotencyKey: "check-back-1",
          options: expect.objectContaining({ delay: 3 * 60 * 60 * 1000, attempts: 3 }),
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("schedules a check back that found its thread busy again under its wait key", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentCheckBackScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleCheckBackAfterBusyThread({
        checkBackId: "check-back-1",
        waitKey: "circle-agent-check-back-check-back-1-wait-2",
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "circle-agent-check-back",
          payload: { checkBackId: "check-back-1" },
          idempotencyKey: "circle-agent-check-back-check-back-1-wait-2",
          options: expect.objectContaining({
            delay: Duration.toMillis(CIRCLE_AGENT_THREAD_RETRY_DELAY),
            attempts: 3,
          }),
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("check back source keys", () => {
  it("round trips the check back id through the turn's source key", () => {
    const sourceKey = circleAgentCheckBackSourceKey("check-back-1");

    expect(sourceKey).toBe("circle-agent-check-back-check-back-1");
    expect(checkBackIdFromSourceKey(sourceKey)).toEqual(Option.some("check-back-1"));
    expect(checkBackIdFromSourceKey("circle-agent-reply-reply-1")).toEqual(Option.none());
    expect(checkBackIdFromSourceKey("circle-agent-check-back-")).toEqual(Option.none());
  });
});
