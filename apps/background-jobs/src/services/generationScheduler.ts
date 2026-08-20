import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { GenerationScheduler, type ScheduleGenerationOptions } from "./generationScheduling";

export const GenerationSchedulerLive = Layer.effect(
  GenerationScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleGeneration: Effect.fn("generation.scheduleGeneration")(function* ({
        memberId,
        chatId,
        newUiMessage,
        modelProvider,
        modelId,
        reasoningEffort,
        streamId,
        unlockId,
      }: ScheduleGenerationOptions) {
        yield* schedule("run-generation", {
          payload: {
            memberId,
            chatId,
            newUiMessage,
            modelProvider,
            modelId,
            reasoningEffort,
            streamId,
            unlockId,
          },
          idempotencyKey: streamId,
        });
      }),
    };
  }),
);
