import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleTranscriptFetchOptions {
  readonly fileUploadId: string;
  readonly trackId: string;
}

export interface VideoSchedulingService {
  readonly scheduleIngest: (
    fileUploadId: string,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleTranscriptFetch: (
    options: ScheduleTranscriptFetchOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class VideoScheduling extends Context.Tag("@reintersect/background-jobs/VideoScheduling")<
  VideoScheduling,
  VideoSchedulingService
>() {}
