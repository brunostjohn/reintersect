import type { MemoryBenchmarkCase, MemoryBenchSession } from "#evals/memory/bench/types";
import { Array, HashMap, HashSet, Option, pipe } from "effect";

const LOCOMO_PLUS_SKIPPED_SESSION_IDS = ["trigger"];

export interface MemoryBenchCaseGroup {
  readonly baseCaseId: string | null;
  readonly cases: ReadonlyArray<MemoryBenchmarkCase>;
}

interface GroupAccumulator {
  readonly groups: ReadonlyArray<MemoryBenchCaseGroup>;
  readonly indexByBaseCaseId: HashMap.HashMap<string, number>;
}

const EMPTY_GROUPS: GroupAccumulator = {
  groups: Array.empty<MemoryBenchCaseGroup>(),
  indexByBaseCaseId: HashMap.empty(),
};

const appendCase = (group: MemoryBenchCaseGroup, benchCase: MemoryBenchmarkCase) => ({
  ...group,
  cases: Array.append(group.cases, benchCase),
});

const openGroup = (
  accumulated: GroupAccumulator,
  benchCase: MemoryBenchmarkCase,
): GroupAccumulator => ({
  groups: Array.append(accumulated.groups, {
    baseCaseId: benchCase.baseCaseId,
    cases: [benchCase],
  }),
  indexByBaseCaseId: Option.match(Option.fromNullable(benchCase.baseCaseId), {
    onNone: () => accumulated.indexByBaseCaseId,
    onSome: (baseCaseId) =>
      HashMap.set(accumulated.indexByBaseCaseId, baseCaseId, accumulated.groups.length),
  }),
});

export const memoryBenchCaseGroups = (cases: ReadonlyArray<MemoryBenchmarkCase>) =>
  Array.reduce(cases, EMPTY_GROUPS, (accumulated, benchCase) =>
    Option.match(
      Option.flatMap(Option.fromNullable(benchCase.baseCaseId), (baseCaseId) =>
        HashMap.get(accumulated.indexByBaseCaseId, baseCaseId),
      ),
      {
        onNone: () => openGroup(accumulated, benchCase),
        onSome: (index) => ({
          ...accumulated,
          groups: Array.modify(accumulated.groups, index, (group) => appendCase(group, benchCase)),
        }),
      },
    ),
  ).groups;

export const memoryBenchSkippedSessionIds = (
  benchCase: MemoryBenchmarkCase,
): ReadonlyArray<string> =>
  benchCase.benchmark === "locomo-plus" ? LOCOMO_PLUS_SKIPPED_SESSION_IDS : Array.empty<string>();

export const memoryBenchBaseSessions = (
  benchCase: MemoryBenchmarkCase,
): ReadonlyArray<MemoryBenchSession> => {
  const excluded = HashSet.fromIterable([
    ...benchCase.addedSessionIds,
    ...memoryBenchSkippedSessionIds(benchCase),
  ]);

  return pipe(
    benchCase.sessions,
    Array.filter((session) => !HashSet.has(excluded, session.id)),
  );
};

export const memoryBenchAddedSessions = (
  benchCase: MemoryBenchmarkCase,
): ReadonlyArray<MemoryBenchSession> => {
  const added = HashSet.fromIterable(benchCase.addedSessionIds);

  return pipe(
    benchCase.sessions,
    Array.filter((session) => HashSet.has(added, session.id)),
  );
};
