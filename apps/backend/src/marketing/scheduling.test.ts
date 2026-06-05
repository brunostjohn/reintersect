import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect } from "effect";
import {
  scheduleActivation,
  scheduleInviteAcceptedMarketing,
  scheduleOnboardingMarketing,
} from "./scheduling";

describe("marketing scheduling", () => {
  it.effect(
    "schedules activation milestones with the canonical job contract",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      yield* scheduleActivation("createdCircle", "user_1");

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        {
          idempotencyKey: "activation-createdCircle-user_1",
          jobId: "record-user-activation-in-marketing",
          options: {},
          payload: { milestone: "createdCircle", userId: "user_1" },
        },
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "schedules onboarding with the canonical job contract",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      yield* scheduleOnboardingMarketing("user_1", "invited");

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        {
          idempotencyKey: "user_1",
          jobId: "onboard-user-in-marketing",
          options: {},
          payload: { source: "invited", userId: "user_1" },
        },
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );

  it.effect(
    "schedules invite acceptance with the canonical job contract",
    Effect.fn(function* () {
      const bgJobs = yield* BackgroundJobsTest;

      yield* scheduleInviteAcceptedMarketing("user_1", "org_1");

      expect(yield* bgJobs.getScheduledJobs).toEqual([
        {
          idempotencyKey: "user_1-org_1",
          jobId: "record-user-accepted-invite-in-marketing",
          options: {},
          payload: { organizationId: "org_1", userId: "user_1" },
        },
      ]);
    }, Effect.provide(BackgroundJobsTestLayer)),
  );
});
