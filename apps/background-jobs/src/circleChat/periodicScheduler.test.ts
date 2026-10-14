import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { CircleChatPeriodicSchedulerLive } from "#circleChat/periodicScheduler";
import { CircleChatPeriodicScheduling } from "#circleChat/periodicScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = CircleChatPeriodicSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

const OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
};

describe("CircleChatPeriodicSchedulerLive", () => {
  it.effect("keys each periodic job so a repeat for the same work is dropped", () =>
    Effect.gen(function* () {
      const scheduling = yield* CircleChatPeriodicScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduling.statusProposals({ teamId: "team-1", requestKey: "team-1-2026-10-11" });
      yield* scheduling.consolidation({
        teamId: "team-1",
        requestKey: "team-1-2026-10-10",
        day: "2026-10-10",
      });
      yield* scheduling.proactiveCheck({
        teamId: "team-1",
        requestKey: "stuck-post-1-2026-10-10",
        candidate: { _tag: "stuck", postId: "post-1" },
      });
      yield* scheduling.smalltalkWindow({
        teamId: "team-1",
        window: {
          key: "extract-circle-chat-smalltalk-memory:team-1",
          throughActivityId: "entry-2",
          startedAt: 1000,
          lastActivityAt: 2000,
          deadlineAt: 1_802_000,
          count: 2,
        },
        nowMs: 2000,
      });
      yield* scheduling.smalltalkRun({ teamId: "team-1", trigger: "more", key: "entry-9" });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "propose-circle-statuses",
          payload: { teamId: "team-1", requestKey: "team-1-2026-10-11" },
          idempotencyKey: "team-1-2026-10-11",
          options: OPTIONS,
        },
        {
          jobId: "consolidate-circle-structure",
          payload: { teamId: "team-1", requestKey: "team-1-2026-10-10", day: "2026-10-10" },
          idempotencyKey: "team-1-2026-10-10",
          options: OPTIONS,
        },
        {
          jobId: "verify-proactive-candidate",
          payload: {
            teamId: "team-1",
            requestKey: "stuck-post-1-2026-10-10",
            candidate: { _tag: "stuck", postId: "post-1" },
          },
          idempotencyKey: "stuck-post-1-2026-10-10",
          options: OPTIONS,
        },
        {
          jobId: "extract-circle-chat-smalltalk-memory",
          payload: { teamId: "team-1", trigger: "window" },
          idempotencyKey: "extract-circle-chat-smalltalk-memory:team-1-1802000",
          options: { ...OPTIONS, delay: 1_800_000 },
        },
        {
          jobId: "extract-circle-chat-smalltalk-memory",
          payload: { teamId: "team-1", trigger: "more" },
          idempotencyKey: "team-1-more-entry-9",
          options: OPTIONS,
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
