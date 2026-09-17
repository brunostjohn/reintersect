import type { MemoryDuplicateRow, MemoryScope } from "@reintersect/agent-memory";
import type { Array } from "effect";

export type ConsolidationSkipReason = "unchanged";

export interface ConsolidationCandidate extends MemoryDuplicateRow {
  readonly aboutMemberId: string | null;
  readonly validUntil: Date | null;
}

export interface ConsolidationCandidateGroup {
  readonly groupId: string;
  readonly memories: Array.NonEmptyReadonlyArray<ConsolidationCandidate>;
  readonly scope: MemoryScope;
}

export interface ConsolidationRunResult {
  readonly conflicts: number;
  readonly costUsd: number;
  readonly groups: number;
  readonly merged: number;
  readonly modelCalls: number;
  readonly promoted: number;
  readonly retired: number;
  readonly skippedReason: ConsolidationSkipReason | null;
}
