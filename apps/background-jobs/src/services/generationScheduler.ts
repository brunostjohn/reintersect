import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import {
  GenerationScheduler,
  type ResumeGenerationOptions,
  type ScheduleGenerationOptions,
} from "./generationScheduling";

export const GenerationSchedulerLive = Layer.effect(
  GenerationScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleGeneration: Effect.fn("generation.scheduleGeneration")(function* ({
        memberId,
        chatId,
        conversationType,
        newUiMessage,
        modelProvider,
        modelId,
        reasoningEffort,
        streamId,
        unlockId,
      }: ScheduleGenerationOptions) {
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": streamId,
          "gen_ai.conversation.id": chatId,
          "gen_ai.provider.name": modelProvider,
          "gen_ai.request.model": modelId,
        });

        yield* schedule("run-generation", {
          payload: {
            memberId,
            chatId,
            conversationType,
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
      resumeGeneration: Effect.fn("generation.resumeGeneration")(function* ({
        memberId,
        chatId,
        conversationType,
        assistantMessageId,
        modelProvider,
        modelId,
        reasoningEffort,
        streamId,
        unlockId,
      }: ResumeGenerationOptions) {
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": streamId,
          "gen_ai.conversation.id": chatId,
          "gen_ai.provider.name": modelProvider,
          "gen_ai.request.model": modelId,
        });

        yield* schedule("run-generation", {
          payload: {
            memberId,
            chatId,
            conversationType,
            assistantMessageId,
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
