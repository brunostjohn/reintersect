import type { MemorySalience } from "#schema/salience";
import type { MemoryScopeKind } from "#schema/scope";
import type { MemoryValidationCode, MemoryValidationIssue } from "./invariants";
import { Array, Option, Order, pipe, Record } from "effect";
import { MEMORY_SALIENCE_RANK } from "#schema/salience";
import { memoryValidationIssue } from "./invariants";
import {
  MAX_MEMORIES_PER_RUN,
  MAX_MEMORIES_PER_SCOPE_PER_RUN,
  MAX_REPOSITORY_MEMORIES_PER_RUN,
} from "./schemas";

export interface MemoryBatchCandidate {
  readonly index: number;
  readonly scopeKey: string;
  readonly scopeKind: MemoryScopeKind;
  readonly contentHash: string;
  readonly salience: MemorySalience;
  readonly text: string;
}

const bySalienceThenIndex = Order.combine(
  Order.mapInput(
    Order.number,
    (candidate: MemoryBatchCandidate) => MEMORY_SALIENCE_RANK[candidate.salience],
  ),
  Order.mapInput(Order.number, (candidate: MemoryBatchCandidate) => candidate.index),
);

export interface MemoryBatchInvariantOptions {
  readonly candidates: ReadonlyArray<MemoryBatchCandidate>;
  readonly currentHashKeys: ReadonlySet<string>;
  readonly forgottenHashes: ReadonlySet<string>;
}

export interface MemoryBatchIssue {
  readonly index: number;
  readonly issue: MemoryValidationIssue;
}

interface BatchIssueOptions {
  readonly candidate: MemoryBatchCandidate;
  readonly code: MemoryValidationCode;
  readonly field: string | null;
  readonly message: string;
}

interface CapAccumulator {
  readonly runCount: number;
  readonly repositoryCount: number;
  readonly scopeCounts: Readonly<Record<string, number>>;
  readonly issues: ReadonlyArray<MemoryBatchIssue>;
}

interface CapOverflow {
  readonly code: MemoryValidationCode;
  readonly message: string;
}

const batchIssue = ({ candidate, code, field, message }: BatchIssueOptions): MemoryBatchIssue => ({
  index: candidate.index,
  issue: memoryValidationIssue({
    code,
    message,
    path: field === null ? ["memories", candidate.index] : ["memories", candidate.index, field],
  }),
});

const dedupeKey = (candidate: MemoryBatchCandidate) =>
  `${candidate.scopeKey}:${candidate.contentHash}`;

const outranks = (candidate: MemoryBatchCandidate, best: MemoryBatchCandidate) => {
  const rank = MEMORY_SALIENCE_RANK[candidate.salience];
  const bestRank = MEMORY_SALIENCE_RANK[best.salience];

  return rank === bestRank ? candidate.text.length > best.text.length : rank < bestRank;
};

const richestOf = (group: Array.NonEmptyReadonlyArray<MemoryBatchCandidate>) =>
  Array.reduce(group, Array.headNonEmpty(group), (best, candidate) =>
    outranks(candidate, best) ? candidate : best,
  );

const duplicateIssues = (candidates: ReadonlyArray<MemoryBatchCandidate>) => {
  const kept = new Set(
    pipe(
      Array.groupBy(candidates, dedupeKey),
      Record.values,
      Array.map((group) => richestOf(group).index),
    ),
  );

  return {
    kept: Array.filter(candidates, (candidate) => kept.has(candidate.index)),
    issues: pipe(
      candidates,
      Array.filter((candidate) => !kept.has(candidate.index)),
      Array.map((candidate) =>
        batchIssue({
          candidate,
          code: "duplicate_in_batch",
          field: "text",
          message: "Another memory in this run already says this",
        }),
      ),
    ),
  };
};

const capOverflow = (
  accumulator: CapAccumulator,
  candidate: MemoryBatchCandidate,
): Option.Option<CapOverflow> => {
  if (accumulator.runCount >= MAX_MEMORIES_PER_RUN) {
    return Option.some({
      code: "run_cap",
      message: `A run records at most ${MAX_MEMORIES_PER_RUN} memories`,
    });
  }
  if (
    candidate.scopeKind === "repository" &&
    accumulator.repositoryCount >= MAX_REPOSITORY_MEMORIES_PER_RUN
  ) {
    return Option.some({
      code: "repository_cap",
      message: `A run records at most ${MAX_REPOSITORY_MEMORIES_PER_RUN} repository memories`,
    });
  }
  if ((accumulator.scopeCounts[candidate.scopeKey] ?? 0) >= MAX_MEMORIES_PER_SCOPE_PER_RUN) {
    return Option.some({
      code: "scope_cap",
      message: `A run records at most ${MAX_MEMORIES_PER_SCOPE_PER_RUN} memories per scope`,
    });
  }

  return Option.none();
};

const capIssues = (candidates: ReadonlyArray<MemoryBatchCandidate>) =>
  Array.reduce(
    Array.sort(candidates, bySalienceThenIndex),
    { runCount: 0, repositoryCount: 0, scopeCounts: {}, issues: [] } as CapAccumulator,
    (accumulator, candidate): CapAccumulator =>
      Option.match(capOverflow(accumulator, candidate), {
        onNone: () => ({
          ...accumulator,
          runCount: accumulator.runCount + 1,
          repositoryCount:
            accumulator.repositoryCount + (candidate.scopeKind === "repository" ? 1 : 0),
          scopeCounts: {
            ...accumulator.scopeCounts,
            [candidate.scopeKey]: (accumulator.scopeCounts[candidate.scopeKey] ?? 0) + 1,
          },
        }),
        onSome: ({ code, message }) => ({
          ...accumulator,
          issues: Array.append(
            accumulator.issues,
            batchIssue({ candidate, code, field: null, message }),
          ),
        }),
      }),
  ).issues;

export const memoryBatchIssues = ({
  candidates,
  currentHashKeys,
  forgottenHashes,
}: MemoryBatchInvariantOptions): ReadonlyArray<MemoryBatchIssue> => {
  const deduped = duplicateIssues(candidates);
  const storedIssue = (candidate: MemoryBatchCandidate) => {
    if (forgottenHashes.has(candidate.contentHash)) {
      return Option.some(
        batchIssue({
          candidate,
          code: "blocked_by_forget",
          field: "text",
          message: "Someone deleted this memory, so it is never written again",
        }),
      );
    }
    if (currentHashKeys.has(dedupeKey(candidate))) {
      return Option.some(
        batchIssue({
          candidate,
          code: "duplicate_of_existing",
          field: "text",
          message: "A current memory in this scope already says this",
        }),
      );
    }

    return Option.none<MemoryBatchIssue>();
  };
  const stored = Array.filterMap(deduped.kept, storedIssue);
  const storedIndexes = new Set(Array.map(stored, (entry) => entry.index));

  return [
    ...deduped.issues,
    ...stored,
    ...capIssues(Array.filter(deduped.kept, (candidate) => !storedIndexes.has(candidate.index))),
  ];
};
