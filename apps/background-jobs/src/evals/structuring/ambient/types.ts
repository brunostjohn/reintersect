import type { Option } from "effect";
import type { AmbientJevAnswers } from "#circleChat/ambient/types";
import type { JevThresholds, ProactiveLevel } from "#circleChat/proactive/types";
import type { Confusion } from "#evals/structuring/lanes/types";

export const AMBIENT_LABELS = [
  "ask",
  "revisit",
  "incident",
  "to_agent",
  "handled",
  "social",
] as const;

export type AmbientLabel = (typeof AMBIENT_LABELS)[number];

export interface AmbientWindow {
  readonly id: string;
  readonly scriptId: string;
  readonly conversation: string;
  readonly through: string;
  readonly fresh: number;
  readonly instructions: ReadonlyArray<string>;
  readonly labels: ReadonlyArray<AmbientLabel>;
  readonly look: boolean;
  readonly note: string;
}

export interface AmbientScoredWindow {
  readonly windowId: string;
  readonly look: boolean;
  readonly labels: ReadonlyArray<AmbientLabel>;
  readonly answers: AmbientJevAnswers;
}

export interface AmbientPoint {
  readonly thresholds: JevThresholds;
  readonly confusion: Confusion;
}

export interface AmbientLevelProposal {
  readonly level: ProactiveLevel;
  readonly target: number;
  readonly current: AmbientPoint;
  readonly proposed: Option.Option<AmbientPoint>;
}

export interface AmbientQuestionScore {
  readonly label: AmbientLabel;
  readonly confusion: Confusion;
}

export interface AmbientLabelCount {
  readonly label: AmbientLabel;
  readonly windows: number;
}

export interface AmbientBalance {
  readonly windows: number;
  readonly looks: number;
  readonly instructed: number;
  readonly labels: ReadonlyArray<AmbientLabelCount>;
}
