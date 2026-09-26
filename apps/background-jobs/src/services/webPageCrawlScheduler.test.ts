import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "@reintersect/background-jobs/test";
import { WebPageCrawlScheduler } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { crawlWebPageDeduplicationId, WebPageCrawlSchedulerLive } from "./webPageCrawlScheduler";

describe("WebPageCrawlScheduler", () => {
  const TestLayer = WebPageCrawlSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

  it("names the dedupe slot after the address hash", () => {
    expect(crawlWebPageDeduplicationId("https://example.com/a")).toMatch(
      /^crawl-web-page:[0-9a-f]{16}$/u,
    );
    expect(crawlWebPageDeduplicationId("https://example.com/a")).not.toBe(
      crawlWebPageDeduplicationId("https://example.com/b"),
    );
  });

  it.effect("queues one deduplicated crawl with a slow bounded retry", () =>
    Effect.gen(function* () {
      const scheduler = yield* WebPageCrawlScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      const requestedBy = { memberId: "member_1", orgId: "org_1", userId: "user_1" };

      yield* scheduler.scheduleCrawl({
        normalizedUrl: "https://example.com/a",
        trigger: "hover",
        requestedBy,
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "crawl-web-page",
          payload: { normalizedUrl: "https://example.com/a", trigger: "hover", requestedBy },
          idempotencyKey: undefined,
          options: {
            attempts: 2,
            backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
            deduplication: { id: crawlWebPageDeduplicationId("https://example.com/a") },
          },
        },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
