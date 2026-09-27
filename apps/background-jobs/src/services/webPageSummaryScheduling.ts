import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export const SUMMARIZE_WEB_PAGE_JOB_ID = "summarize-web-page";

export interface ScheduleWebPageSummaryOptions {
  readonly webPageId: string;
  readonly version: number;
}

export interface WebPageSummarySchedulerService {
  readonly scheduleSummary: (
    options: ScheduleWebPageSummaryOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class WebPageSummaryScheduler extends Context.Tag(
  "@reintersect/background-jobs/WebPageSummaryScheduler",
)<WebPageSummaryScheduler, WebPageSummarySchedulerService>() {}
