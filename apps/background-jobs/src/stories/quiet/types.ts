import type { StoryPhase } from "@reintersect/effect/schema";
import type { StoryStatusRow } from "#stories/write/applyTypes";
import type { CoveredActivityFacts } from "#stories/write/coveredActivity";

export type StoryQuietStatus = Pick<StoryStatusRow, "phase" | "phaseChangedAt">;

export interface LockedQuietActivityOptions {
  readonly storyId: string;
  readonly facts: CoveredActivityFacts;
}

export interface StorySweepPhaseMove {
  readonly changeId: string;
  readonly from: StoryPhase;
  readonly to: StoryPhase;
  readonly at: Date;
}
