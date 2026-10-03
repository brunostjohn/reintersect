import { Duration, Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  CIRCLE_AGENT_CHECK_BACK_JOB_ID,
  CircleAgentCheckBackScheduling,
  type ScheduleCircleAgentCheckBackAfterBusyThreadOptions,
  type ScheduleCircleAgentCheckBackOptions,
} from "./checkBackTypes";
import { CIRCLE_AGENT_THREAD_RETRY_DELAY } from "./threadLock";

const CHECK_BACK_RETRY_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const CircleAgentCheckBackSchedulerLive = Layer.effect(
  CircleAgentCheckBackScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleCheckBack: Effect.fn("circleAgent.scheduleCheckBack")(function* ({
        checkBackId,
        delay,
      }: ScheduleCircleAgentCheckBackOptions) {
        yield* Effect.annotateCurrentSpan({ "circle_agent.check_back_id": checkBackId });

        yield* schedule(CIRCLE_AGENT_CHECK_BACK_JOB_ID, {
          payload: { checkBackId },
          ...CHECK_BACK_RETRY_OPTIONS,
          delay: Duration.toMillis(delay),
          idempotencyKey: checkBackId,
        });
      }),
      scheduleCheckBackAfterBusyThread: Effect.fn("circleAgent.scheduleCheckBackAfterBusyThread")(
        function* ({ checkBackId, waitKey }: ScheduleCircleAgentCheckBackAfterBusyThreadOptions) {
          yield* Effect.annotateCurrentSpan({ "circle_agent.check_back_id": checkBackId });

          yield* schedule(CIRCLE_AGENT_CHECK_BACK_JOB_ID, {
            payload: { checkBackId },
            ...CHECK_BACK_RETRY_OPTIONS,
            delay: Duration.toMillis(CIRCLE_AGENT_THREAD_RETRY_DELAY),
            idempotencyKey: waitKey,
          });
        },
      ),
    };
  }),
);
