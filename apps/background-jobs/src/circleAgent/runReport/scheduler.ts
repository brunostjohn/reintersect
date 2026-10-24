import { Duration, Effect, Layer } from "effect";
import { CIRCLE_AGENT_THREAD_RETRY_DELAY } from "#circleAgent/threadLock";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CIRCLE_AGENT_RUN_REPORT_JOB_ID,
  type CircleAgentRunReportPayload,
  CircleAgentRunReportScheduling,
  RUN_REPORT_DELAY,
  runReportJobKey,
  type ScheduleRunReportAfterBusyThreadOptions,
} from "./types";

const RUN_REPORT_RETRY_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const CircleAgentRunReportSchedulerLive = Layer.effect(
  CircleAgentRunReportScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleRunReport: Effect.fn("circleAgent.scheduleRunReport")(function* (
        payload: CircleAgentRunReportPayload,
      ) {
        yield* Effect.annotateCurrentSpan({ "gen_ai.conversation.id": payload.runId });

        yield* schedule(CIRCLE_AGENT_RUN_REPORT_JOB_ID, {
          payload,
          ...RUN_REPORT_RETRY_OPTIONS,
          delay: Duration.toMillis(RUN_REPORT_DELAY),
          idempotencyKey: runReportJobKey(payload),
        });
      }),
      scheduleRunReportAfterBusyThread: Effect.fn("circleAgent.scheduleRunReportAfterBusyThread")(
        function* ({ payload, waitKey }: ScheduleRunReportAfterBusyThreadOptions) {
          yield* Effect.annotateCurrentSpan({ "gen_ai.conversation.id": payload.runId });

          yield* schedule(CIRCLE_AGENT_RUN_REPORT_JOB_ID, {
            payload,
            ...RUN_REPORT_RETRY_OPTIONS,
            delay: Duration.toMillis(CIRCLE_AGENT_THREAD_RETRY_DELAY),
            idempotencyKey: waitKey,
          });
        },
      ),
    };
  }),
);
