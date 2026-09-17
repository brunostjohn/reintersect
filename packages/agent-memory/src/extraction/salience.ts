import type { MemorySalience } from "#schema/salience";
import type { MemoryValidationIssue, MemoryValidationPath } from "./invariants";
import type { MemoryChecked } from "./resolve";
import { Array, Option, pipe } from "effect";
import {
  DEFAULT_MEMORY_SALIENCE,
  MAX_CORE_MEMORIES_PER_RUN,
  MEMORY_SALIENCES,
} from "#schema/salience";
import { memoryValidationIssue } from "./invariants";

const CORE_OVERFLOW_SALIENCE: MemorySalience = "useful";

export interface ResolveSalienceOptions {
  readonly salience: MemorySalience | null;
  readonly path: MemoryValidationPath;
}

export const resolveSalience = ({
  salience,
  path,
}: ResolveSalienceOptions): MemoryChecked<MemorySalience> =>
  Option.match(Option.fromNullable(salience), {
    onNone: () => ({
      value: DEFAULT_MEMORY_SALIENCE,
      issues: [
        memoryValidationIssue({
          code: "salience_unknown",
          path: [...path, "salience"],
          message: `A memory is one of ${Array.join(MEMORY_SALIENCES, ", ")}`,
        }),
      ],
    }),
    onSome: (value) => ({ value, issues: [] }),
  });

export interface CoreSalienceCandidate {
  readonly index: number;
  readonly salience: MemorySalience;
}

export interface CappedCoreSalience {
  readonly demotions: ReadonlyMap<number, MemorySalience>;
  readonly issues: ReadonlyArray<MemoryValidationIssue>;
}

export const capCoreSalience = (
  candidates: ReadonlyArray<CoreSalienceCandidate>,
): CappedCoreSalience => {
  const overflow = pipe(
    candidates,
    Array.filter((candidate) => candidate.salience === "core"),
    Array.drop(MAX_CORE_MEMORIES_PER_RUN),
  );

  return {
    demotions: new Map(
      Array.map(overflow, (candidate) => [candidate.index, CORE_OVERFLOW_SALIENCE] as const),
    ),
    issues: Array.map(overflow, (candidate) =>
      memoryValidationIssue({
        code: "core_salience_cap",
        path: ["memories", candidate.index, "salience"],
        message: `A run keeps at most ${MAX_CORE_MEMORIES_PER_RUN} core memories`,
      }),
    ),
  };
};
