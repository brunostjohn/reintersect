import { Effect, Layer } from "effect";
import {
  CALL_DEBRIEF_JOB_ID,
  CALL_DEBRIEF_JOB_OPTIONS,
  callDebriefJobKey,
} from "#calls/debrief/constants";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { CallDebriefScheduling, type ScheduleCallDebriefOptions } from "./callDebriefScheduling";

export const CallDebriefSchedulerLive = Layer.effect(
  CallDebriefScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleCallDebrief: Effect.fn("callDebrief.schedule")(function* ({
        callId,
        transcriptVersion,
      }: ScheduleCallDebriefOptions) {
        yield* schedule(CALL_DEBRIEF_JOB_ID, {
          payload: { callId },
          ...CALL_DEBRIEF_JOB_OPTIONS,
          idempotencyKey: callDebriefJobKey(callId, transcriptVersion),
        });
      }),
    };
  }),
);
