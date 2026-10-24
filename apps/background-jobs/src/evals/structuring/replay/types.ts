import type {
  SettledOutput,
  StatusOutput,
  StatusPhase,
} from "@reintersect/chat-structuring/contract";
import type { SettledTrigger } from "@reintersect/chat-structuring/status";
import type { Option } from "effect";
import { REACTION_ACCEPTANCE } from "@reintersect/chat-structuring/status";

export const REPLAY_TASKS = ["settled", "status"] as const;

export type ReplayTask = (typeof REPLAY_TASKS)[number];

export interface ReplayOptions {
  readonly task: ReplayTask;
  readonly inputs: string;
  readonly labels: string;
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
  readonly concurrency: number;
  readonly answers: Option.Option<string>;
}

export interface ReplayCommand {
  readonly _tag: "cardReplay";
  readonly options: ReplayOptions;
}

export interface LineFailure {
  readonly line: number;
  readonly id: string | null;
  readonly reason: string;
}

export interface DecodedFile<A> {
  readonly path: string;
  readonly sha256: string;
  readonly lines: number;
  readonly rows: ReadonlyArray<A>;
  readonly failures: ReadonlyArray<LineFailure>;
}

export interface LabelledRows<R, L> {
  readonly pairs: ReadonlyArray<{ readonly row: R; readonly label: L }>;
  readonly unlabelled: number;
  readonly orphanLabels: ReadonlyArray<string>;
  readonly labelsOnUndecodedRows: number;
  readonly duplicateIds: ReadonlyArray<string>;
  readonly duplicateLabelIds: ReadonlyArray<string>;
}

export interface ModelTrace<A> {
  readonly first: A | null;
  readonly firstProblems: ReadonlyArray<string>;
  readonly last: A | null;
  readonly problems: ReadonlyArray<string>;
  readonly repaired: boolean;
  readonly valid: boolean;
  readonly costUsd: number | null;
  readonly latencyMs: number;
  readonly fallbackReason: string | null;
}

export type AnsweredCall<A> = { readonly _tag: "Answered" } & ModelTrace<A>;

export type ModelCall<A> =
  | { readonly _tag: "NotAsked" }
  | { readonly _tag: "Failed" }
  | AnsweredCall<A>;

export const SETTLED_STAGES = ["model", "validated", "anchored", "recorded"] as const;

export type SettledStage = (typeof SETTLED_STAGES)[number];

export const SETTLED_LABEL_CLASSES = [
  "agreed",
  "revived",
  "principle",
  "opinion",
  "pushback",
  "logistics",
  "answer_ack",
  "self",
  "task_accept",
  "status_ack",
  "no_proposal",
  "joke",
] as const;

export type SettledLabelClass = (typeof SETTLED_LABEL_CLASSES)[number];

export interface SettledReplayLabel {
  readonly agreed: boolean;
  readonly postId: string;
  readonly class: SettledLabelClass | null;
  readonly hard: boolean;
  readonly proposalIds: ReadonlyArray<string>;
  readonly acceptIds: ReadonlyArray<string>;
  readonly alternateIds: ReadonlyArray<ReadonlyArray<string>>;
}

export const SETTLED_GATES = ["messages", "reactions"] as const;

export type SettledGate = (typeof SETTLED_GATES)[number];

export const PRODUCTION_GATE: SettledGate = REACTION_ACCEPTANCE ? "reactions" : "messages";

export interface SettledGateResult {
  readonly anchoredProposalId: string | null;
  readonly evidenceMessageIds: ReadonlyArray<string>;
  readonly recordedProposalId: string | null;
}

export interface LoggedSettled {
  readonly promptVersion: string;
  readonly outcome: string;
  readonly trigger: SettledTrigger;
  readonly agreed: boolean | null;
  readonly serviceTier: string | null;
}

export interface SettledReplayResult {
  readonly id: string;
  readonly label: SettledReplayLabel;
  readonly logged: LoggedSettled;
  readonly trigger: SettledTrigger | null;
  readonly answer: ModelCall<SettledOutput>;
  readonly gates: Readonly<Record<SettledGate, SettledGateResult>>;
  readonly stages: Readonly<Record<SettledStage, boolean>>;
}

export const STATUS_LABEL_PHASES = ["discussing", "waiting", "agreed", "done", "doing"] as const;

export type StatusLabelPhase = (typeof STATUS_LABEL_PHASES)[number];

export interface StatusReading {
  readonly phase: StatusPhase;
  readonly waitingOn: ReadonlyArray<string>;
  readonly waitingOnRoom: boolean;
}

export interface StatusLabel {
  readonly phase: StatusLabelPhase;
  readonly waitingOn: ReadonlyArray<string>;
}

export interface LoggedStatus {
  readonly promptVersion: string;
  readonly outcome: string;
  readonly statusId: string | null;
  readonly serviceTier: string | null;
}

export interface StatusReplayResult {
  readonly id: string;
  readonly label: StatusLabel;
  readonly logged: LoggedStatus;
  readonly answer: ModelCall<StatusOutput>;
  readonly model: StatusReading | null;
  readonly final: StatusReading;
  readonly changed: boolean;
}
