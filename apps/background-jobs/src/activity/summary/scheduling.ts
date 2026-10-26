import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ActivitySummaryTarget {
  readonly memberId: string;
  readonly subjectKey: string;
}

export interface ActivitySummaryRevision extends ActivitySummaryTarget {
  readonly revision: number;
  readonly generationCount: number;
}

export interface ActivitySummaryFlushRequest {
  readonly memberId: string;
  readonly subjectKey: string;
  readonly delayMs: number;
  readonly idempotencyKey: string;
}

export class ActivitySummaryScheduling extends Context.Tag(
  "@reintersect/background-jobs/ActivitySummaryScheduling",
)<
  ActivitySummaryScheduling,
  {
    readonly flush: (
      request: ActivitySummaryFlushRequest,
    ) => Effect.Effect<void, AddJobError | GetQueueError>;
    readonly advance: (revision: ActivitySummaryRevision) => Effect.Effect<void>;
  }
>() {}
