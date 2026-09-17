import type { MemoryBenchEvidence, MemoryBenchRetrievedMemory } from "#evals/memory/bench/types";
import { Array, HashSet, pipe } from "effect";

export interface MemoryBenchRetrievalRecallOptions {
  readonly evidence: MemoryBenchEvidence;
  readonly retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>;
}

const coveredIds = (
  retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>,
  select: (memory: MemoryBenchRetrievedMemory) => ReadonlyArray<string>,
) => pipe(retrieved, Array.flatMap(select), HashSet.fromIterable);

export const memoryBenchRetrievalRecall = ({
  evidence,
  retrieved,
}: MemoryBenchRetrievalRecallOptions) => {
  const byTurn = Array.isNonEmptyReadonlyArray(evidence.turnIds);
  const targets = HashSet.fromIterable(byTurn ? evidence.turnIds : evidence.sessionIds);

  if (HashSet.size(targets) === 0) {
    return null;
  }

  const covered = coveredIds(retrieved, (memory) =>
    byTurn ? memory.sourceTurnIds : memory.sourceSessionIds,
  );

  return HashSet.size(HashSet.intersection(targets, covered)) / HashSet.size(targets);
};
