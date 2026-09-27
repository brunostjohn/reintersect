import type { ScheduleDocumentSummaryOptions } from "./documentSummaryScheduling";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { DocumentSummaryScheduler } from "./documentSummaryScheduling";

const DOCUMENT_SUMMARY_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  removeOnFail: true,
} as const;

export const DocumentSummarySchedulerLive = Layer.effect(
  DocumentSummaryScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleSummary: Effect.fn("assets.scheduleDocumentSummary")(function* ({
        derivationRevision,
        fileUploadId,
      }: ScheduleDocumentSummaryOptions) {
        yield* schedule("summarize-document", {
          payload: { fileUploadId },
          idempotencyKey: `${fileUploadId}-${derivationRevision}`,
          ...DOCUMENT_SUMMARY_JOB_OPTIONS,
        });
      }),
    };
  }),
);
