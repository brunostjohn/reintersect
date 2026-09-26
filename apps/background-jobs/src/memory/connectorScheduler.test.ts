import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const ORGANIZATION_ID = "organization-1";
const POST_ID = "post-1";
const COMMENT_ID = "reply-1";
const EXTERNAL_REF = "web:https://docs.bullmq.io/guide/workers/stalled-jobs";

const testLayer = ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("ConnectorScheduling reference contexts", () => {
  it.effect("debounces one context write per post host and reference", () =>
    Effect.gen(function* () {
      const scheduling = yield* ConnectorScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleReferenceContext({
        commentId: null,
        externalRef: EXTERNAL_REF,
        postId: POST_ID,
      });
      yield* scheduling.scheduleReferenceContext({
        commentId: COMMENT_ID,
        externalRef: EXTERNAL_REF,
        postId: POST_ID,
      });

      expect(yield* scheduled.getScheduledJobs).toEqual([
        expect.objectContaining({
          jobId: "write-reference-context",
          payload: { postId: POST_ID, commentId: null, externalRef: EXTERNAL_REF },
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            delay: 10_000,
            deduplication: {
              id: `reference-context:${POST_ID}:post:${EXTERNAL_REF}`,
              ttl: 30_000,
              extend: true,
              replace: true,
            },
          },
        }),
        expect.objectContaining({
          jobId: "write-reference-context",
          payload: { postId: POST_ID, commentId: COMMENT_ID, externalRef: EXTERNAL_REF },
          options: expect.objectContaining({
            deduplication: expect.objectContaining({
              id: `reference-context:${POST_ID}:${COMMENT_ID}:${EXTERNAL_REF}`,
            }),
          }),
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("debounces one refresh per workspace reference", () =>
    Effect.gen(function* () {
      const scheduling = yield* ConnectorScheduling;
      const scheduled = yield* BackgroundJobsTest;

      yield* scheduling.scheduleReferenceContextRefresh({
        externalRef: EXTERNAL_REF,
        organizationId: ORGANIZATION_ID,
      });

      expect(yield* scheduled.getScheduledJobs).toEqual([
        expect.objectContaining({
          jobId: "refresh-reference-contexts",
          payload: { organizationId: ORGANIZATION_ID, externalRef: EXTERNAL_REF },
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            delay: 30_000,
            deduplication: {
              id: `reference-contexts-refresh:${ORGANIZATION_ID}:${EXTERNAL_REF}`,
              ttl: 60_000,
              extend: true,
              replace: true,
            },
          },
        }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
