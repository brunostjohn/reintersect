import type { VoiceMemoSummaryAnswer } from "@reintersect/voice";
import type { Option } from "effect";
import type { MemoryEvalUsage } from "#evals/memory/runs/usage";
import type { MemoSummaryFixture, MemoSummarySlice } from "./fixture.ts";
import type { PreparedMemoSummary } from "./input.ts";
import type { MemoSummaryScore } from "./score.ts";

export type MemoSummaryPath = "model" | "short";

export interface MemoCase {
  readonly name: string;
  readonly value: MemoSummaryFixture;
  readonly prepared: PreparedMemoSummary;
}

export interface MemoCaseRun extends MemoCase {
  readonly run: number;
  readonly model: string;
  readonly judge: boolean;
}

export interface MemoSummaryRunOptions {
  readonly directory: string;
  readonly runs: number;
  readonly model: string;
  readonly out: Option.Option<string>;
  readonly judge: boolean;
  readonly allowPaid: boolean;
}

export interface MemoSummaryRescoreOptions {
  readonly report: string;
  readonly out: Option.Option<string>;
}

export type VoiceEvalCommand =
  | { readonly _tag: "memoSummaryValidate"; readonly directory: string }
  | { readonly _tag: "memoSummaryRun"; readonly options: MemoSummaryRunOptions }
  | { readonly _tag: "memoSummaryRescore"; readonly options: MemoSummaryRescoreOptions };

export interface JudgedGist {
  readonly status: "judged";
  readonly supported: boolean;
  readonly unsupported: ReadonlyArray<string>;
  readonly reason: string;
  readonly usage: MemoryEvalUsage;
}

export interface FailedGistJudge {
  readonly status: "failed";
  readonly error: string;
}

export type GistJudgement = JudgedGist | FailedGistJudge;

interface MemoSummaryAttemptBase {
  readonly fixture: string;
  readonly slice: MemoSummarySlice;
  readonly run: number;
  readonly path: MemoSummaryPath;
}

export interface CompletedMemoSummaryAttempt extends MemoSummaryAttemptBase {
  readonly status: "completed";
  readonly latencyMs: number;
  readonly usage: MemoryEvalUsage;
  readonly output: VoiceMemoSummaryAnswer;
  readonly score: MemoSummaryScore;
  readonly judge: GistJudgement | null;
}

export interface FailedMemoSummaryAttempt extends MemoSummaryAttemptBase {
  readonly status: "invalid" | "failed";
  readonly error: string;
}

export type MemoSummaryAttempt = CompletedMemoSummaryAttempt | FailedMemoSummaryAttempt;
