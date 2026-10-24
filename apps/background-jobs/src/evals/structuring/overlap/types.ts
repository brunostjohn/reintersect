import type { SameTopicInput } from "@reintersect/chat-structuring/contract";
import type { Option } from "effect";
import type { OverlapIneligibleReason } from "#circleChat/overlap/types";
import type { ProactiveLevel } from "#circleChat/proactive/types";
import type { Confusion } from "#evals/structuring/lanes/types";

export const OVERLAP_RELATIONS = ["same", "related", "different"] as const;

export type OverlapRelation = (typeof OVERLAP_RELATIONS)[number];

export interface OverlapPair {
  readonly id: string;
  readonly scriptId: string;
  readonly source: string;
  readonly candidate: string;
  readonly at: string;
  readonly relation: OverlapRelation;
  readonly note: string;
}

export interface BuiltOverlapPair {
  readonly pair: OverlapPair;
  readonly gate: Option.Option<OverlapIneligibleReason>;
  readonly input: SameTopicInput;
  readonly prompt: string;
}

export interface OverlapThresholdScore {
  readonly threshold: number;
  readonly levels: ReadonlyArray<ProactiveLevel>;
  readonly confusion: Confusion;
}

export interface OverlapRelationCount {
  readonly gold: OverlapRelation;
  readonly judged: OverlapRelation;
  readonly pairs: number;
}
