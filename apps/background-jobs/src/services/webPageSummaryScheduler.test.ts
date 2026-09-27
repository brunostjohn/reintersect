import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { WebPageSummarySchedulerLive } from "./webPageSummaryScheduler";
import { WebPageSummaryScheduler } from "./webPageSummaryScheduling";

const testLayer = WebPageSummarySchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("WebPageSummaryScheduler", () => {
  it.effect("deduplicates on the page and version and drops the job when it fails for good", () =>
    Effect.gen(function* () {
      const summaries = yield* WebPageSummaryScheduler;
      const scheduled = yield* BackgroundJobsTest;

      yield* summaries.scheduleSummary({ webPageId: "page-1", version: 4 });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({ jobId: "summarize-web-page", payload: { webPageId: "page-1" } }),
      );
      expect(job?.options).toMatchObject({
        attempts: 3,
        removeOnFail: true,
        deduplication: { id: "web-summary:page-1:4" },
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
