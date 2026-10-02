import type { WarmAccountPayload } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { WarmupSchedulerLive } from "./scheduler";
import { WarmupScheduling } from "./scheduling";

const PAYLOAD: WarmAccountPayload = {
  authId: "auth-1",
  userId: "user-1",
  dayLocal: "2026-10-05",
  plannedAt: Date.parse("2026-10-05T05:00:00.000Z"),
};

const TestLayer = WarmupSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("WarmupSchedulerLive", () => {
  it.effect("enqueues one warm-up per account and local day with the full payload", () =>
    Effect.gen(function* () {
      const scheduling = yield* WarmupScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleWarmAccount(PAYLOAD);

      expect(yield* jobs.getScheduledJobs).toStrictEqual([
        {
          jobId: "warm-model-account",
          payload: {
            authId: "auth-1",
            userId: "user-1",
            dayLocal: "2026-10-05",
            plannedAt: Date.parse("2026-10-05T05:00:00.000Z"),
          },
          idempotencyKey: "auth-1-2026-10-05",
          options: {},
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
