import type { ConversationType, ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { AgentUIMessage } from "#exports/ai/index";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, type Effect } from "effect";

export interface ScheduleGenerationOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly conversationType: ConversationType;
  readonly newUiMessage: AgentUIMessage;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly streamId: string;
  readonly unlockId: string;
}

export interface ResumeGenerationOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly conversationType: ConversationType;
  readonly assistantMessageId?: string;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly streamId: string;
  readonly unlockId: string;
}

export interface GenerationSchedulerService {
  scheduleGeneration: (
    options: ScheduleGenerationOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  resumeGeneration: (
    options: ResumeGenerationOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class GenerationScheduler extends Context.Tag(
  "@reintersect/background-jobs/GenerationScheduler",
)<GenerationScheduler, GenerationSchedulerService>() {}
