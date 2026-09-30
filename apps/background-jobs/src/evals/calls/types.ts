import type { CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import type { LiveWindowScore } from "./liveScore";

export interface LiveAttemptUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
}

export interface CompletedLiveAttempt {
  readonly fixture: string;
  readonly run: number;
  readonly completed: true;
  readonly latencyMs: number;
  readonly usage: LiveAttemptUsage;
  readonly output: CallMinuteOutput;
  readonly score: LiveWindowScore;
}

export interface FailedLiveAttempt {
  readonly fixture: string;
  readonly run: number;
  readonly completed: false;
  readonly error: string;
}

export type LiveAttempt = CompletedLiveAttempt | FailedLiveAttempt;
