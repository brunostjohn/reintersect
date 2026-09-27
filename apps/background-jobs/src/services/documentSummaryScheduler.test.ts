import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { DocumentSummarySchedulerLive } from "./documentSummaryScheduler";
import { DocumentSummaryScheduler } from "./documentSummaryScheduling";

const testLayer = DocumentSummarySchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer));

describe("DocumentSummaryScheduler", () => {
  it.effect("keys the job on the file and revision and drops it when it fails for good", () =>
    Effect.gen(function* () {
      const summaries = yield* DocumentSummaryScheduler;
      const scheduled = yield* BackgroundJobsTest;

      yield* summaries.scheduleSummary({ derivationRevision: 3, fileUploadId: "file-1" });
      const [job] = yield* scheduled.getScheduledJobs;

      expect(job).toEqual(
        expect.objectContaining({
          jobId: "summarize-document",
          payload: { fileUploadId: "file-1" },
          idempotencyKey: "file-1-3",
        }),
      );
      expect(job?.options).toMatchObject({ attempts: 3, removeOnFail: true });
    }).pipe(Effect.provide(testLayer)),
  );
});
