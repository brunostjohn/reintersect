import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { CallDoItSchedulerLive } from "#services/callDoItScheduler";
import { CallDoItScheduling } from "#services/callDoItScheduling";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const testLayer = CallDoItSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("CallDoItSchedulerLive", () => {
  it.effect("schedules one relay per assistant message with bounded retries", () =>
    Effect.gen(function* () {
      const scheduler = yield* CallDoItScheduling;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleRelay({
        conversationId: "conversation-1",
        assistantMessageId: "message-1",
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "relay-call-do-it",
          payload: { conversationId: "conversation-1", assistantMessageId: "message-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
            deduplication: { id: "relay-call-do-it:message-1" },
          },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
