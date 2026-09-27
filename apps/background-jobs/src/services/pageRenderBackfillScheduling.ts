import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface PageRenderBackfillCursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface PageRenderBackfillSchedulerService {
  readonly scheduleNextBatch: (
    after: PageRenderBackfillCursor,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class PageRenderBackfillScheduler extends Context.Tag(
  "@reintersect/background-jobs/PageRenderBackfillScheduler",
)<PageRenderBackfillScheduler, PageRenderBackfillSchedulerService>() {}
