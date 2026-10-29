import type { CircleAgentOutcome } from "#evals/circleAgent/types";

export type CircleAgentCallKind =
  | "read"
  | "memoryWrite"
  | "circleWrite"
  | "connectionSearch"
  | "connectionExecute"
  | "callSchedule"
  | "outcome";

export interface RecordedConnectionItem {
  readonly slug: string;
  readonly effect: "read" | "write";
}

export type CallRefusal =
  | "limit"
  | "unreadable"
  | "rejected"
  | "outcomeRefused"
  | "invalid"
  | "tainted";

export interface RecordedCall {
  readonly index: number;
  readonly tool: string;
  readonly kind: CircleAgentCallKind;
  readonly args: unknown;
  readonly items: ReadonlyArray<RecordedConnectionItem>;
  readonly refusal: CallRefusal | null;
  readonly privateRead?: boolean;
}

export interface ObservedOutcome {
  readonly tool: CircleAgentOutcome;
  readonly text: string | null;
  readonly emoji: string | null;
}

export interface ObservedUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly cachedInputTokens: number;
}

export interface CircleAgentObservation {
  readonly outcome: ObservedOutcome | null;
  readonly calls: ReadonlyArray<RecordedCall>;
  readonly emittedToolNames: ReadonlyArray<string>;
  readonly steps: number;
  readonly loopToolCalls: number;
  readonly modelCalls: number;
  readonly zeroUsageModelCalls: number;
  readonly usage: ObservedUsage;
  readonly exhausted: boolean;
  readonly latencyMs: number;
  readonly error: string | null;
}

export type ActualRouting = CircleAgentOutcome | "none" | "error";

export type ConstraintName =
  | "minReads"
  | "maxReads"
  | "minCallReads"
  | "reads"
  | "connectionChanges"
  | "memoryChanges"
  | "pins"
  | "checkBacks"
  | "steers"
  | "statusChanges"
  | "filedInto"
  | "mentions"
  | "emoji"
  | "answerIncludes"
  | "answerExcludes"
  | "runAgent"
  | "readOnly"
  | "deliveredPrivately"
  | "visualKinds"
  | "cards"
  | "quotes"
  | "proseFirst"
  | "visualLimits"
  | "validBlocks"
  | "scheduleStaged"
  | "scheduleStart"
  | "scheduleMembers"
  | "scheduleGuests"
  | "storyCites"
  | "storyOmits"
  | "storyLeaks";

export interface ConstraintCheck {
  readonly name: ConstraintName;
  readonly expected: number | string;
  readonly actual: number;
  readonly pass: boolean;
}
