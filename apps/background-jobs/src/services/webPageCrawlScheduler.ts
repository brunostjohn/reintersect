import { createHash } from "node:crypto";
import { WebPageCrawlScheduler } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { CRAWL_WEB_PAGE_JOB_ID, type CrawlWebPagePayload } from "#jobs/crawlWebPage/types";

export { CRAWL_WEB_PAGE_JOB_ID, CrawlWebPagePayload } from "#jobs/crawlWebPage/types";

export const CRAWL_WEB_PAGE_JOB_OPTIONS = {
  attempts: 2,
  backoff: { type: "exponential", delay: 30_000, jitter: 0.2 },
} as const;

export const crawlWebPageDeduplicationId = (normalizedUrl: string) =>
  `${CRAWL_WEB_PAGE_JOB_ID}:${createHash("sha256").update(normalizedUrl).digest("hex").slice(0, 16)}`;

export const WebPageCrawlSchedulerLive = Layer.effect(
  WebPageCrawlScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleCrawl: Effect.fn("webPages.scheduleCrawl")(function* (payload: CrawlWebPagePayload) {
        yield* schedule(CRAWL_WEB_PAGE_JOB_ID, {
          payload,
          ...CRAWL_WEB_PAGE_JOB_OPTIONS,
          deduplication: { id: crawlWebPageDeduplicationId(payload.normalizedUrl) },
        }).pipe(
          Effect.catchTags({
            AddJobError: (error) =>
              Effect.logWarning("Could not queue a web page crawl", { jobId: error.jobId }),
            GetQueueError: (error) =>
              Effect.logWarning("Could not find the web page crawl queue", { jobId: error.jobId }),
          }),
        );
      }),
    };
  }),
);
