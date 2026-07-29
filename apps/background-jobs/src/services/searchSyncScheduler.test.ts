import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { Effect } from "effect";
import { SearchSyncScheduler } from "./searchSync";
import { SearchSyncSchedulerLive } from "./searchSyncScheduler";

describe("SearchSyncScheduler", () => {
  it.effect("queues a replaceable trailing post reconciliation", () =>
    Effect.gen(function* () {
      const scheduler = yield* SearchSyncScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.schedulePostSync("post-1");

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "sync-post-to-meilisearch",
          payload: { postId: "post-1" },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
            delay: 1000,
            deduplication: {
              id: "post:post-1",
              ttl: 900,
              extend: true,
              replace: true,
            },
          },
        },
      ]);
    }).pipe(Effect.provide(SearchSyncSchedulerLive), Effect.provide(BackgroundJobsTestLayer)),
  );
});
