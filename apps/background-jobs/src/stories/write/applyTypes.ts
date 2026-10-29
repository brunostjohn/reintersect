import type { StoryCitationRef, StoryPhase } from "@reintersect/effect/schema";
import type { StoryAgentOp, StoryOpResult } from "@reintersect/story-doc";
import type { Option } from "effect";
import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";

export const STORY_APPLY_DROP_REASONS = [
  "conflict",
  "rejected",
  "unsupported",
  "owned",
  "phaseHeld",
  "uncovered",
  "duplicate",
  "retold",
  "budgetAfterDrops",
] as const;

export type StoryApplyDropReason = (typeof STORY_APPLY_DROP_REASONS)[number];

export type StoryAppliedResult = Extract<StoryOpResult, { readonly _tag: "applied" }>;

export interface StoryOpPlan {
  readonly index: number;
  readonly op: StoryOp;
  readonly primary: ReadonlyArray<StoryAgentOp>;
  readonly cleanup: ReadonlyArray<StoryAgentOp>;
}

export interface StoryOpDropped {
  readonly index: number;
  readonly op: StoryOp;
  readonly reason: StoryApplyDropReason;
}

export interface StoryOpWritten {
  readonly index: number;
  readonly op: StoryOp;
  readonly results: ReadonlyArray<StoryAppliedResult>;
}

export interface StoryPhaseMove {
  readonly from: StoryPhase;
  readonly to: StoryPhase;
}

export interface StoryStatusRow {
  readonly phase: StoryPhase;
  readonly phaseSource: "machine" | "person";
  readonly phaseChangedAt: Date;
  readonly waitingOnMemberIds: ReadonlyArray<string>;
  readonly waitingOnPersonIds: ReadonlyArray<string>;
  readonly waitingOnProbablePersonIds: ReadonlyArray<string>;
  readonly waitingOnLabel: string | null;
}

export interface StoryWhereStands {
  readonly text: string | null;
  readonly sources: ReadonlyArray<StoryCitationRef>;
}

export interface ApplyWriterPassOptions {
  readonly reason: StoryRevisionReasonForWrite;
  readonly result: StoryWriterPassResult;
}

export type StoryRevisionReasonForWrite =
  | "scheduled"
  | "urgent"
  | "manual"
  | "correction"
  | "distill";

export interface StoryPassApplied {
  readonly revisionId: Option.Option<string>;
  readonly applied: ReadonlyArray<StoryOpWritten>;
  readonly dropped: ReadonlyArray<StoryOpDropped>;
  readonly conflicted: boolean;
  readonly phaseMove: Option.Option<StoryPhaseMove>;
}
