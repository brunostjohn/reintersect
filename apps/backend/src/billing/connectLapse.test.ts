import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { createTestPgliteLayer, createTestPrismaLayerUsingPglite } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { scheduleConnectSubscriptionLifecycle } from "./connectLapse";

const testLayer = Layer.mergeAll(
  PrismaService.Default.pipe(
    Layer.provide(
      createTestPrismaLayerUsingPglite().pipe(Layer.provideMerge(createTestPgliteLayer(true))),
    ),
  ),
  BackgroundJobsTestLayer,
);

interface SubscriptionFixture {
  readonly status: string;
  readonly trialEnd?: Date;
}

const replaceSubscriptions = (subscriptions: ReadonlyArray<SubscriptionFixture>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.subscription.deleteMany({ where: { referenceId: REINTERSECT_ORG_ID } });
    yield* Effect.forEach(subscriptions, ({ status, trialEnd }) =>
      db.subscription.create({
        data: { plan: "cartographer", referenceId: REINTERSECT_ORG_ID, status, trialEnd },
      }),
    );
  });

const scheduledJobs = Effect.flatMap(BackgroundJobsTest, (bgJobs) =>
  Effect.map(bgJobs.getScheduledJobs, (jobs) =>
    jobs.map(({ jobId, payload }) => ({ jobId, payload })),
  ),
);

describe("scheduleConnectSubscriptionLifecycle", () => {
  it.effect("pauses connections when the workspace has no billable subscription", () =>
    Effect.gen(function* () {
      yield* replaceSubscriptions([{ status: "canceled" }]);

      yield* scheduleConnectSubscriptionLifecycle(REINTERSECT_ORG_ID);

      expect(yield* scheduledJobs).toEqual([
        {
          jobId: "connect-pause-organization",
          payload: { organizationId: REINTERSECT_ORG_ID },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("pauses connections when the trial has ended", () =>
    Effect.gen(function* () {
      yield* replaceSubscriptions([{ status: "trialing", trialEnd: new Date(0) }]);

      yield* scheduleConnectSubscriptionLifecycle(REINTERSECT_ORG_ID);

      expect(yield* scheduledJobs).toEqual([
        {
          jobId: "connect-pause-organization",
          payload: { organizationId: REINTERSECT_ORG_ID },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes connections while another subscription is still billable", () =>
    Effect.gen(function* () {
      yield* replaceSubscriptions([{ status: "canceled" }, { status: "active" }]);

      yield* scheduleConnectSubscriptionLifecycle(REINTERSECT_ORG_ID);

      expect(yield* scheduledJobs).toEqual([
        {
          jobId: "connect-resume-organization",
          payload: { organizationId: REINTERSECT_ORG_ID },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes connections during a live trial", () =>
    Effect.gen(function* () {
      yield* replaceSubscriptions([
        { status: "trialing", trialEnd: new Date(Date.now() + 86_400_000) },
      ]);

      yield* scheduleConnectSubscriptionLifecycle(REINTERSECT_ORG_ID);

      expect(yield* scheduledJobs).toEqual([
        {
          jobId: "connect-resume-organization",
          payload: { organizationId: REINTERSECT_ORG_ID },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
