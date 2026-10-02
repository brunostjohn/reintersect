import type { ConversationType, ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { Effect } from "effect";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context } from "effect";

export interface ScheduleCircleAgentRunGenerationOptions {
  readonly memberId: string;
  readonly chatId: string;
  readonly conversationType: ConversationType;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort?: ReasoningEffort;
  readonly streamId: string;
  readonly unlockId: string;
  readonly assistantMessageId: string;
  readonly assistantEventId: string;
  readonly posthogSessionId?: string;
}

export interface ScheduleCircleAgentDecisionGatheringOptions {
  readonly decisionRunId: string;
}

export interface ScheduleCircleAgentReplyFollowUpsOptions {
  readonly commentId: string;
  readonly repliesToId: string | null;
  readonly mentionedMemberIds: ReadonlyArray<string>;
}

export interface ScheduleCircleAgentPostResourceBindingOptions {
  readonly postId: string;
}

export interface CircleAgentSchedulingService {
  readonly scheduleRunGeneration: (
    options: ScheduleCircleAgentRunGenerationOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleDecisionGathering: (
    options: ScheduleCircleAgentDecisionGatheringOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleReplyFollowUps: (
    options: ScheduleCircleAgentReplyFollowUpsOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
  readonly scheduleBindPostResources: (
    options: ScheduleCircleAgentPostResourceBindingOptions,
  ) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class CircleAgentScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleAgentScheduling",
)<CircleAgentScheduling, CircleAgentSchedulingService>() {}
