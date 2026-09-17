import type { FileSystem, HttpClient, Path } from "@effect/platform";
import type { MemoryCampaignConfig } from "#evals/memory/bench/route";
import type { MemoryBenchmark, MemoryBenchTier } from "#evals/memory/bench/types";
import { Console, Effect, Option, Schema } from "effect";
import { parseEvalFlags } from "#evals/flags";
import { memoryBenchCompare, renderMemoryBenchComparison } from "#evals/memory/bench/compare";
import { fetchMemoryBenchmark } from "#evals/memory/bench/fetch";
import { memoryBenchGate } from "#evals/memory/bench/gate";
import { memoryBenchReport, renderMemoryBenchReportTables } from "#evals/memory/bench/report";
import { MemoryCampaignConfigSchema } from "#evals/memory/bench/route";
import {
  MEMORY_BENCH_MAX_CONCURRENCY,
  resolveMemoryBenchRoute,
  runMemoryBenchmark,
} from "#evals/memory/bench/run";
import { readMemoryBenchArtifacts } from "#evals/memory/bench/runArtifact";
import { MEMORY_BENCH_RUN_STEPS } from "#evals/memory/bench/steps";
import { MEMORY_BENCH_TIERS, MEMORY_BENCHMARKS } from "#evals/memory/bench/types";

const BENCH_RUN_ROUTE_ID = "bench-route";

const printJson = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

const decodeBenchmark = Schema.decodeUnknownOption(Schema.Literal(...MEMORY_BENCHMARKS));

const decodeTier = Schema.decodeUnknownOption(Schema.Literal(...MEMORY_BENCH_TIERS));

const decodeRoute = Schema.decodeUnknownOption(MemoryCampaignConfigSchema);

const decodeLimit = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.positive()),
);

const decodeCap = Schema.decodeUnknownOption(Schema.NumberFromString.pipe(Schema.positive()));

const decodeConcurrency = Schema.decodeUnknownOption(
  Schema.NumberFromString.pipe(Schema.int(), Schema.between(1, MEMORY_BENCH_MAX_CONCURRENCY)),
);

const optionalFlag = <A>(
  value: string | undefined,
  decode: (input: string) => Option.Option<A>,
): Option.Option<A | undefined> => (value === undefined ? Option.some(undefined) : decode(value));

const decodeRouteSpec = (value: string) => {
  const [kind, ...rest] = value.split(":");

  if (kind === "openrouter" && rest.length === 2) {
    return decodeRoute({
      id: BENCH_RUN_ROUTE_ID,
      route: kind,
      model: rest[0],
      reasoningEffort: rest[1],
    });
  }
  if (kind === "subscription" && rest.length === 3) {
    return decodeRoute({
      id: BENCH_RUN_ROUTE_ID,
      route: kind,
      provider: rest[0],
      model: rest[1],
      reasoningEffort: rest[2],
    });
  }

  return Option.none<typeof MemoryCampaignConfigSchema.Type>();
};

interface BenchReportOptions {
  readonly benchmark: MemoryBenchmark | null;
  readonly outDir: string;
}

const printMemoryBenchReport = Effect.fn("evals.memory.commands.benchReport")(function* ({
  benchmark,
  outDir,
}: BenchReportOptions) {
  const artifacts = yield* readMemoryBenchArtifacts(outDir);
  const report = memoryBenchReport({ artifacts, benchmark, outDir });

  yield* renderMemoryBenchReportTables(report);

  return report;
});

const benchFetchCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const dataDir = flags.get("out");
  if (dataDir === undefined || dataDir.length === 0) return Option.none();

  return Option.map(decodeBenchmark(positionals[0]), (benchmark) =>
    fetchMemoryBenchmark({ benchmark, dataDir }).pipe(Effect.flatMap(printJson)),
  );
};

const benchReportCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [outDir] = positionals;
  if (outDir === undefined) return Option.none();

  return Option.map(optionalFlag(flags.get("benchmark"), decodeBenchmark), (benchmark) =>
    printMemoryBenchReport({ benchmark: benchmark ?? null, outDir }).pipe(
      Effect.flatMap(printJson),
    ),
  );
};

const benchCompareCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [baselineDir, candidateDir] = positionals;
  if (baselineDir === undefined || candidateDir === undefined) return Option.none();

  return Option.map(optionalFlag(flags.get("benchmark"), decodeBenchmark), (benchmark) =>
    memoryBenchCompare({ baselineDir, benchmark: benchmark ?? "locomo", candidateDir }).pipe(
      Effect.tap((comparison) => Console.error(renderMemoryBenchComparison(comparison))),
      Effect.flatMap(printJson),
    ),
  );
};

const benchGateCommand = (paths: readonly string[]) => {
  const { positionals, flags } = parseEvalFlags(paths);
  const [outDir] = positionals;
  if (outDir === undefined) return Option.none();

  return Option.map(optionalFlag(flags.get("cases"), decodeLimit), (cases) =>
    memoryBenchGate({ cases, outDir }).pipe(Effect.flatMap(printJson)),
  );
};

export const memoryBenchCommandWithoutModel = (
  command: string,
  paths: readonly string[],
): Option.Option<
  Effect.Effect<void, unknown, FileSystem.FileSystem | HttpClient.HttpClient | Path.Path>
> => {
  if (command === "bench-fetch") return benchFetchCommand(paths);
  if (command === "bench-compare") return benchCompareCommand(paths);
  if (command === "bench-gate") return benchGateCommand(paths);
  if (command === "bench-report") return benchReportCommand(paths);

  return Option.none();
};

interface BenchRunOptions {
  readonly benchmark: MemoryBenchmark;
  readonly capUsd: number | undefined;
  readonly concurrency: number | undefined;
  readonly dataDir: string;
  readonly limit: number | undefined;
  readonly outDir: string;
  readonly route: MemoryCampaignConfig | undefined;
  readonly tier: MemoryBenchTier;
}

const runBenchmark = ({ route, ...options }: BenchRunOptions) =>
  resolveMemoryBenchRoute(route).pipe(
    Effect.flatMap((resolvedRoute) =>
      runMemoryBenchmark({ ...options, route: resolvedRoute, steps: MEMORY_BENCH_RUN_STEPS }),
    ),
    Effect.flatMap(printJson),
  );

export const memoryCommandWithBenchmark = (command: string, paths: readonly string[]) => {
  if (command !== "bench-run") return Option.none();

  const { positionals, flags } = parseEvalFlags(paths);
  const [benchmark, dataDir] = positionals;
  const outDir = flags.get("out");
  if (dataDir === undefined || outDir === undefined || outDir.length === 0) return Option.none();

  return Option.map(
    Option.all({
      benchmark: decodeBenchmark(benchmark),
      capUsd: optionalFlag(flags.get("cap"), decodeCap),
      concurrency: optionalFlag(flags.get("concurrency"), decodeConcurrency),
      limit: optionalFlag(flags.get("limit"), decodeLimit),
      route: optionalFlag(flags.get("route"), decodeRouteSpec),
      tier: decodeTier(flags.get("tier")),
    }),
    (resolved) => runBenchmark({ ...resolved, dataDir, outDir }),
  );
};
