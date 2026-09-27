import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleDocumentSummaryOptions {
  readonly fileUploadId: string;
  readonly derivationRevision: number;
}

export interface DocumentSummarySchedulerService {
  readonly scheduleSummary: (
    options: ScheduleDocumentSummaryOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class DocumentSummaryScheduler extends Context.Tag(
  "@reintersect/background-jobs/DocumentSummaryScheduler",
)<DocumentSummaryScheduler, DocumentSummarySchedulerService>() {}
