import type { MemorySchedulingService } from "#memory/scheduling";
import { Effect, Layer } from "effect";
import { MemoryScheduling } from "#memory/scheduling";

export const memorySchedulingNoop: MemorySchedulingService = {
  scheduleConversationExtraction: () => Effect.void,
  rescheduleConversationExtraction: () => Effect.void,
  scheduleProfileRefresh: () => Effect.void,
  scheduleDeferredProfileRefresh: () => Effect.void,
  scheduleDecisionMirror: () => Effect.void,
  scheduleCodingSessionExtraction: () => Effect.void,
  scheduleIngestedCodingSessionExtraction: () => Effect.void,
  schedulePostExtraction: () => Effect.void,
  scheduleCallExtraction: () => Effect.void,
  scheduleCallMirror: () => Effect.void,
  scheduleBackfill: () => Effect.void,
  scheduleMemoryReinforcement: () => Effect.void,
  scheduleDerivedPostLinks: () => Effect.void,
  scheduleChatImportMemory: () => Effect.void,
  scheduleMemoryClarification: () => Effect.void,
};

export const MemorySchedulingNoop = Layer.succeed(MemoryScheduling, memorySchedulingNoop);
