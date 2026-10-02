import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  INITIATION_OPEN_JOB_OPTIONS,
  InitiationScheduling,
  initiationTurnKey,
  type ScheduleInitiatedTurnOptions,
  type ScheduleInitiationOpenOptions,
} from "#memory/initiations/scheduling";

export const InitiationSchedulerLive = Layer.effect(
  InitiationScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleInitiationOpen: Effect.fn("memory.initiations.scheduleOpen")(function* ({
        initiationId,
      }: ScheduleInitiationOpenOptions) {
        yield* schedule("open-agent-initiated-conversation", {
          payload: { initiationId },
          ...INITIATION_OPEN_JOB_OPTIONS,
          idempotencyKey: initiationId,
        });
      }),
      scheduleInitiatedTurn: Effect.fn("memory.initiations.scheduleTurn")(function* ({
        chatId,
        conversationType,
        initiationId,
        memberId,
        modelId,
        modelProvider,
        reasoningEffort,
        streamId,
        unlockId,
      }: ScheduleInitiatedTurnOptions) {
        yield* schedule("run-generation", {
          payload: {
            memberId,
            chatId,
            conversationType,
            modelProvider,
            modelId,
            reasoningEffort,
            streamId,
            unlockId,
            initiationId,
          },
          idempotencyKey: initiationTurnKey(initiationId),
        });
      }),
    };
  }),
);
