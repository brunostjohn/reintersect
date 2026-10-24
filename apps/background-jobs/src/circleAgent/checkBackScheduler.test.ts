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
import { VIDEO_WAIT_RECHECK_DELAY } from "./videoWaitTypes";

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

  it.effect("keys the first video wait by turn and asset and every later hop by its attempt", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleAgentCheckBackScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      const payload = {
        assetId: "asset-video",
        organizationId: "org-1",
        postId: "post-1",
        threadRootId: "reply-root",
        requestedByMemberId: "member-1",
        turnId: "turn-1",
        attempt: 1,
      };

      yield* scheduling.scheduleVideoWait({ payload, delay: VIDEO_WAIT_RECHECK_DELAY });
      yield* scheduling.scheduleVideoWait({
        payload: { ...payload, attempt: 2 },
        delay: Duration.seconds(27),
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "circle-agent-video-wait",
          payload,
          idempotencyKey: "turn-1-asset-video",
          options: expect.objectContaining({ delay: 30_000, attempts: 3 }),
        },
        {
          jobId: "circle-agent-video-wait",
          payload: { ...payload, attempt: 2 },
          idempotencyKey: "turn-1-asset-video-2",
          options: expect.objectContaining({ delay: 27_000, attempts: 3 }),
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
