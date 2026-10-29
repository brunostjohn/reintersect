import type { Duration } from "effect";
import type { CascadeOutcome, WindowUrgency } from "#stories/assign/types";
import type { StoryDetectionTrigger } from "#stories/themes/types";
import type {
  STORY_AGENT_RUN_ACTIONS,
  STORY_WRITE_REFRESH_CAUSES,
  StoryEvidenceRefSchema,
  StoryWriteRefreshCauseSchema,
  WriteStoryPayload,
} from "./contract.ts";

export type StoryEvidenceRef = typeof StoryEvidenceRefSchema.Type;

export type StoryAgentRunAction = (typeof STORY_AGENT_RUN_ACTIONS)[number];

export interface MarkStoryDirtyOptions {
  readonly storyId: string;
  readonly urgency: WindowUrgency;
}

export type StoryWriteRefreshCauseName = (typeof STORY_WRITE_REFRESH_CAUSES)[number];

export type StoryWriteRefreshCause = typeof StoryWriteRefreshCauseSchema.Type;

export interface RequestStoryWriteOptions {
  readonly storyId: string;
  readonly reason: "manual" | "correction";
  readonly refreshCause?: StoryWriteRefreshCause;
}

export type StoryWritePayload = typeof WriteStoryPayload.Type;

export interface ScheduleStoryWindowOptions {
  readonly storyId: string;
  readonly urgency: WindowUrgency;
  readonly deadlineAt: number;
}

export interface DeferStoryWriteOptions {
  readonly payload: StoryWritePayload;
  readonly delay: Duration.Duration;
}

export interface RequeueStoryWriteOptions {
  readonly storyId: string;
}

export interface StoryRoomOptions {
  readonly organizationId: string;
  readonly roomKey: string;
}

export interface RequestDetectionOptions extends StoryRoomOptions {
  readonly trigger: StoryDetectionTrigger;
}

export interface ChainPrivateRoomDetectionOptions {
  readonly organizationId: string;
  readonly trigger: StoryDetectionTrigger;
}

export interface RescorePooledUnitsOptions extends StoryRoomOptions {
  readonly storyIds: ReadonlyArray<string>;
}

export interface StoryUnitRoom {
  readonly unitKey: string;
  readonly roomKey: string;
}

export interface AssignStoryUnitsOptions {
  readonly organizationId: string;
  readonly units: ReadonlyArray<StoryUnitRoom>;
}

export interface PoolGrowthOptions extends StoryRoomOptions {
  readonly count: number;
}

export interface RejudgeOptions extends StoryRoomOptions {
  readonly unitKeys: ReadonlyArray<string>;
}

export interface ApplyCascadeOutcomeOptions extends StoryRoomOptions {
  readonly outcome: CascadeOutcome;
}

export interface RequestEvidencePurgeOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<StoryEvidenceRef>;
  readonly restartKey?: string;
  readonly requeue?: StoryEvidencePurgeRequeue;
}

export interface StoryEvidencePurgeRequeue {
  readonly attempt: number;
  readonly delay: Duration.Duration;
}

export interface RequestAgentRunOptions {
  readonly runId: string;
  readonly action: StoryAgentRunAction;
}

export interface RequestMergeOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly intoStoryId: string;
  readonly requestedByMemberId: string;
}
