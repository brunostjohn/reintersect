import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  type CallDoItRelayTarget,
  CallDoItScheduling,
  RELAY_CALL_DO_IT_JOB_ID,
  RELAY_CALL_DO_IT_JOB_OPTIONS,
  relayCallDoItDeduplicationId,
} from "./callDoItScheduling";

export const CallDoItSchedulerLive = Layer.effect(
  CallDoItScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleRelay: Effect.fn("callDoIt.scheduleRelay")(function* (payload: CallDoItRelayTarget) {
        yield* schedule(RELAY_CALL_DO_IT_JOB_ID, {
          payload,
          ...RELAY_CALL_DO_IT_JOB_OPTIONS,
          deduplication: { id: relayCallDoItDeduplicationId(payload.assistantMessageId) },
        });
      }),
    };
  }),
);
