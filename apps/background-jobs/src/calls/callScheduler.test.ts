import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { CallSchedulerLive } from "./callScheduler";
import { CallScheduling } from "./scheduling";

const TestLayer = CallSchedulerLive.pipe(
  Layer.provideMerge(Layer.mergeAll(BackgroundJobsTestLayer, NotificationsTestLayer)),
);

describe("CallSchedulerLive", () => {
  it.effect("maps each call scheduling request to its job, key and options", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleSummarize({
        callId: "c1",
        transcriptVersion: 2,
        processingAttempt: 1,
      });
      yield* scheduling.scheduleFinalize({
        callId: "c1",
        attempt: 3,
        processingAttempt: 1,
        delayMs: 30_000,
      });
      yield* scheduling.scheduleCapEnd({
        callId: "c1",
        startedAtMs: 1000,
        phase: "warn",
        delayMs: 60_000,
      });
      yield* scheduling.scheduleRemoveCallNotifications("c1");
      yield* scheduling.scheduleRecapEmail({ callInviteId: "i1" });
      yield* scheduling.scheduleRecapEmail({
        callInviteId: "i2",
        sentBy: { memberId: "m1", atMs: 5000 },
      });

      expect(yield* jobs.getScheduledJobs).toEqual([
        {
          jobId: "summarize-call",
          payload: { callId: "c1" },
          idempotencyKey: "summarize:c1:2:1",
          options: { attempts: 2, backoff: { type: "exponential", delay: 30_000 } },
        },
        {
          jobId: "finalize-call",
          payload: { callId: "c1", attempt: 3 },
          idempotencyKey: "finalize:c1:3:1",
          options: { delay: 30_000 },
        },
        {
          jobId: "end-call-at-cap",
          payload: { callId: "c1", startedAtMs: 1000, phase: "warn" },
          idempotencyKey: undefined,
          options: { delay: 60_000, deduplication: { id: "cap:c1:warn", replace: true } },
        },
        {
          jobId: "remove-notifications",
          payload: { deleteKey: "call::c1" },
          idempotencyKey: "remove-call-notifications:c1",
          options: {},
        },
        {
          jobId: "cancel-activity-requests",
          payload: { requestIdentity: "call:c1:join" },
          idempotencyKey: "cancel-call-join:c1",
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
          },
        },
        {
          jobId: "send-call-recap-email",
          payload: { callInviteId: "i1" },
          idempotencyKey: "recap-email:i1",
          options: {},
        },
        {
          jobId: "send-call-recap-email",
          payload: { callInviteId: "i2", sentById: "m1" },
          idempotencyKey: "recap-email:i2:5000",
          options: {},
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("dispatches one listener run per call and dispatch time without retries", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.scheduleListen({ callId: "c1", dispatchedAtMs: 5000 });

      expect(yield* jobs.getScheduledJobs).toEqual([
        {
          jobId: "listen-call",
          payload: { callId: "c1" },
          idempotencyKey: "listen:c1:5000",
          options: { attempts: 1 },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("revalidates public recaps without a job id so later changes always run", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallScheduling;
      const jobs = yield* BackgroundJobsTest;

      yield* scheduling.schedulePublicRecapRevalidation({ callIds: ["c1", "c2"], delayMs: 30_000 });

      expect(yield* jobs.getScheduledJobs).toEqual([
        {
          jobId: "revalidate-public-recaps",
          payload: { callIds: ["c1", "c2"] },
          idempotencyKey: undefined,
          options: {
            delay: 30_000,
            attempts: 3,
            backoff: { type: "exponential", delay: 5000 },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("sends one call nudge notification per call and member, as the asker", () =>
    Effect.gen(function* () {
      const scheduling = yield* CallScheduling;
      const notifications = yield* NotificationsTest;

      yield* scheduling.scheduleNudge({
        callId: "c1",
        memberId: "m2",
        reason: "asked",
        entity: null,
        quote: null,
        askedByMemberId: "m1",
        whileAway: false,
      });
      yield* scheduling.scheduleNudge({
        callId: "c1",
        memberId: "m3",
        reason: "topic",
        entity: "pricing page",
        quote: "Let's look at the pricing page again.",
        askedByMemberId: null,
        whileAway: true,
      });

      expect(yield* notifications.getScheduledNotifications).toEqual([
        {
          id: "call-nudge",
          payload: {
            callId: "c1",
            memberId: "m2",
            reason: "asked",
            entity: null,
            quote: null,
            askedByMemberId: "m1",
            whileAway: false,
          },
          idempotencyKey: "c1:m2",
          actorId: "m1",
          options: {},
        },
        {
          id: "call-nudge",
          payload: {
            callId: "c1",
            memberId: "m3",
            reason: "topic",
            entity: "pricing page",
            quote: "Let's look at the pricing page again.",
            askedByMemberId: null,
            whileAway: true,
          },
          idempotencyKey: "c1:m3",
          actorId: undefined,
          options: {},
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
