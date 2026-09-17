import type {
  MemoryBenchmark,
  MemoryBenchmarkCase,
  MemoryBenchTier,
} from "#evals/memory/bench/types";
import { Path } from "@effect/platform";
import { Array, Effect, Match } from "effect";
import { loadLocomoCases } from "#evals/memory/bench/loaders/locomo";
import { loadLocomoPlusCases } from "#evals/memory/bench/loaders/locomoPlus";
import { loadWorkplaceCases } from "#evals/memory/bench/loaders/workplace";

const LOCOMO_FILE = "locomo10.json";

const LOCOMO_PLUS_FILE = "locomo_plus.json";

const WORKPLACE_FILE = "workplace.json";

const SMOKE_LOCOMO_CONVERSATIONS = 1;

const SMOKE_LOCOMO_PLUS_ITEMS = 20;

interface BenchmarkTierOptions {
  readonly dataDir: string;
  readonly tier: MemoryBenchTier;
}

const locomoPath = (dataDir: string, path: Path.Path) => path.join(dataDir, "locomo", LOCOMO_FILE);

const locomoTierCases = Effect.fn("evals.memory.bench.locomoTier")(function* ({
  dataDir,
  tier,
}: BenchmarkTierOptions) {
  const path = yield* Path.Path;

  const cases = yield* loadLocomoCases(locomoPath(dataDir, path));

  return tier === "smoke" ? Array.take(cases, SMOKE_LOCOMO_CONVERSATIONS) : cases;
});

const locomoPlusTierCases = Effect.fn("evals.memory.bench.locomoPlusTier")(function* ({
  dataDir,
  tier,
}: BenchmarkTierOptions) {
  const path = yield* Path.Path;

  const cases = yield* loadLocomoPlusCases({
    locomoPath: locomoPath(dataDir, path),
    locomoPlusPath: path.join(dataDir, "locomo-plus", LOCOMO_PLUS_FILE),
  });

  return tier === "smoke" ? Array.take(cases, SMOKE_LOCOMO_PLUS_ITEMS) : cases;
});

const workplaceCases = Effect.fn("evals.memory.bench.workplaceTier")(function* ({
  dataDir,
}: BenchmarkTierOptions) {
  const path = yield* Path.Path;

  return yield* loadWorkplaceCases(path.join(dataDir, "workplace", WORKPLACE_FILE));
});

export interface LoadMemoryBenchmarkCasesOptions {
  readonly benchmark: MemoryBenchmark;
  readonly dataDir: string;
  readonly only: ReadonlyArray<string>;
  readonly tier: MemoryBenchTier;
}

const matchesOnly = (caseId: string, only: ReadonlyArray<string>) =>
  Array.isEmptyReadonlyArray(only) || Array.some(only, (prefix) => caseId.startsWith(prefix));

export const loadMemoryBenchmarkCases = Effect.fn("evals.memory.bench.loadCases")(function* ({
  benchmark,
  dataDir,
  only,
  tier,
}: LoadMemoryBenchmarkCasesOptions) {
  const cases: ReadonlyArray<MemoryBenchmarkCase> = yield* Match.value(benchmark).pipe(
    Match.when("locomo", () => locomoTierCases({ dataDir, tier })),
    Match.when("locomo-plus", () => locomoPlusTierCases({ dataDir, tier })),
    Match.when("workplace", () => workplaceCases({ dataDir, tier })),
    Match.exhaustive,
  );

  return Array.filter(cases, (benchmarkCase) => matchesOnly(benchmarkCase.caseId, only));
});
