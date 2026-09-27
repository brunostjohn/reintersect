import type { ScheduleWebPageSummaryOptions } from "./webPageSummaryScheduling";
import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SUMMARIZE_WEB_PAGE_JOB_ID, WebPageSummaryScheduler } from "./webPageSummaryScheduling";

const WEB_PAGE_SUMMARY_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
  removeOnFail: true,
} as const;

export const webPageSummaryDeduplicationId = ({
  version,
  webPageId,
}: ScheduleWebPageSummaryOptions) => `web-summary:${webPageId}:${version}`;

export const WebPageSummarySchedulerLive = Layer.effect(
  WebPageSummaryScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleSummary: Effect.fn("webPages.scheduleSummary")(function* (
        options: ScheduleWebPageSummaryOptions,
      ) {
        yield* schedule(SUMMARIZE_WEB_PAGE_JOB_ID, {
          payload: { webPageId: options.webPageId },
          deduplication: { id: webPageSummaryDeduplicationId(options) },
          ...WEB_PAGE_SUMMARY_JOB_OPTIONS,
        });
      }),
    };
  }),
);
