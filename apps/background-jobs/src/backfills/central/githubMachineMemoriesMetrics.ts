import type {
  CandidateMemory,
  GithubSourceRow,
  GithubSourceVerdicts,
  ImportVerdictKind,
  MemoryPath,
} from "./githubMachineMemoriesVerdicts";
import { Array, Option, Order, pipe, Record } from "effect";
import { rollUpImportVerdicts } from "./githubMachineMemoriesImports";
import { MEMORY_PATHS, sourceVerdict } from "./githubMachineMemoriesVerdicts";

const BOT_METRIC_PREFIX = "bot:";

const TOP_BOT_NAMES = 5;

export const pathCounts = (paths: ReadonlyArray<MemoryPath>) =>
  Record.fromEntries(
    Array.map(
      MEMORY_PATHS,
      (path) => [path, Array.filter(paths, (judged) => judged === path).length] as const,
    ),
  );

export const botNameCounts = (verdicts: GithubSourceVerdicts) =>
  pipe(
    Record.values(verdicts),
    Array.filterMap((judged) =>
      judged.verdict === "machine" ? Option.fromNullable(judged.name) : Option.none(),
    ),
    Array.groupBy((name) => `${BOT_METRIC_PREFIX}${name}`),
    Record.map((names) => names.length),
  );

interface RolledUpCounterOptions {
  readonly memories: ReadonlyArray<CandidateMemory>;
  readonly verdicts: GithubSourceVerdicts;
  readonly kind: GithubSourceRow["kind"];
}

const rolledUpCounter = ({ memories, verdicts, kind }: RolledUpCounterOptions) => {
  const rolledUp = Array.filterMap(memories, (memory) => {
    const sources = Array.filter(memory.sources, (source) => source.kind === kind);

    return Array.isNonEmptyReadonlyArray(sources)
      ? Option.some(
          rollUpImportVerdicts(Array.map(sources, (source) => sourceVerdict(verdicts, source)))
            .verdict,
        )
      : Option.none();
  });

  return (verdict: ImportVerdictKind) =>
    Array.filter(rolledUp, (judged) => judged === verdict).length;
};

export const importCounts = (
  memories: ReadonlyArray<CandidateMemory>,
  verdicts: GithubSourceVerdicts,
) => {
  const counted = rolledUpCounter({ memories, verdicts, kind: "import" });

  return {
    import_machine: counted("machine"),
    import_human: counted("human"),
    import_unknown: counted("unknown"),
  };
};

export const descriptionCounts = (
  memories: ReadonlyArray<CandidateMemory>,
  verdicts: GithubSourceVerdicts,
) => {
  const counted = rolledUpCounter({ memories, verdicts, kind: "description" });

  return {
    description_machine: counted("machine"),
    description_human: counted("human"),
    description_unknown: counted("unknown"),
  };
};

const BY_COUNT_DESCENDING = Order.reverse(
  Order.mapInput(Order.number, ([, count]: readonly [string, number]) => count),
);

export const recordMetrics = (counts: Readonly<Record<string, number>>) => {
  const [totals, bots] = Array.partition(Record.toEntries(counts), ([key]) =>
    key.startsWith(BOT_METRIC_PREFIX),
  );

  return Record.fromEntries([
    ...totals,
    ...Array.take(Array.sort(bots, BY_COUNT_DESCENDING), TOP_BOT_NAMES),
  ]);
};
