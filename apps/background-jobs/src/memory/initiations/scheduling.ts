import type { ConversationType, ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export const INITIATION_OPEN_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;

export const initiationTurnKey = (initiationId: string) => `agent-initiation-${initiationId}`;

export interface ScheduleInitiationOpenOptions {
  readonly initiationId: string;
}

export interface ScheduleInitiatedTurnOptions {
  readonly chatId: string;
  readonly conversationType: ConversationType;
  readonly initiationId: string;
  readonly memberId: string;
  readonly modelId: string;
  readonly modelProvider: ModelProvider;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly streamId: string;
  readonly unlockId: string;
}

export interface InitiationSchedulingService {
  readonly scheduleInitiationOpen: (
    options: ScheduleInitiationOpenOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleInitiatedTurn: (
    options: ScheduleInitiatedTurnOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class InitiationScheduling extends Context.Tag(
  "@reintersect/background-jobs/InitiationScheduling",
)<InitiationScheduling, InitiationSchedulingService>() {}
