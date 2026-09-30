import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleCallDebriefOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export interface CallDebriefSchedulingService {
  readonly scheduleCallDebrief: (
    options: ScheduleCallDebriefOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CallDebriefScheduling extends Context.Tag(
  "@reintersect/background-jobs/CallDebriefScheduling",
)<CallDebriefScheduling, CallDebriefSchedulingService>() {}
