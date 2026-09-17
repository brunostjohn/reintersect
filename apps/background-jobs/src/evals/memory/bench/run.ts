import type { MemoryCampaignConfig } from "#evals/memory/bench/route";
import type { MemoryBenchRunContext, MemoryBenchRunSteps } from "#evals/memory/bench/steps";
import type { MemoryBenchmark, MemoryBenchTier } from "#evals/memory/bench/types";
import type { MemoryModelRoute } from "#memory/types";
import { FileSystem, Path } from "@effect/platform";
import { Array, Config, Effect, Either, Option, pipe, Ref, Schema } from "effect";
import { memoryBenchAnswerModelMetadata } from "#evals/memory/bench/answer";
import {
  addMemoryBenchCost,
  MEMORY_BENCH_ZERO_COST_TOTALS,
  makeMemoryBenchCostCap,
  memoryBenchCostCapUsdConfig,
} from "#evals/memory/bench/costCap";
import { memoryBenchCaseGroups } from "#evals/memory/bench/groups";
import { memoryBenchJudgeModelMetadata } from "#evals/memory/bench/judges/model";
import { campaignRoute } from "#evals/memory/bench/route";
import {
  readMemoryBenchArtifacts,
  removeMemoryBenchStop,
  writeMemoryBenchStop,
} from "#evals/memory/bench/runArtifact";
import {
  MEMORY_BENCH_INITIAL_RUN_STATE,
  memoryBenchStop,
  runMemoryBenchGroup,
} from "#evals/memory/bench/runGroup";
import { makeMemoryEvalHalt } from "#evals/memory/runs/halt";
import { makeMemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import { makeEvalProgress } from "#evals/progress";

const MEMORY_BENCH_CACHE_DIRECTORY = "cache";

const MEMORY_BENCH_DEFAULT_CONCURRENCY = 4;

export const MEMORY_BENCH_MAX_CONCURRENCY = 16;

const memoryBenchConcurrency = (requested: number | undefined) =>
  Math.min(
    Math.max(Math.trunc(requested ?? MEMORY_BENCH_DEFAULT_CONCURRENCY), 1),
    MEMORY_BENCH_MAX_CONCURRENCY,
  );

class MemoryBenchRunStoppedError extends Schema.TaggedError<MemoryBenchRunStoppedError>()(
  "MemoryBenchRunStoppedError",
  { message: Schema.String },
) {}

const benchCaseSelectors = Config.string("DECISION_EVAL_ONLY").pipe(
  Config.map((value) =>
    pipe(
      value.split(","),
      Array.map((token) => token.trim()),
      Array.filter((token) => token.length > 0),
    ),
  ),
  Config.withDefault(Array.empty<string>()),
);

const benchRetrievalMode = Config.boolean("MEMORY_FORCE_HYBRID").pipe(
  Config.withDefault(false),
  Config.map((forced): "hybrid" | "keyword" => (forced ? "hybrid" : "keyword")),
);

const memoryBenchRouteLabel = (config: MemoryCampaignConfig) =>
  config.route === "openrouter"
    ? `openrouter:${config.model}:${config.reasoningEffort}`
    : `subscription:${config.provider}:${config.model}:${config.reasoningEffort}`;

export interface MemoryBenchRoute {
  readonly label: string;
  readonly route: MemoryModelRoute;
}

export const resolveMemoryBenchRoute = Effect.fn("evals.memory.bench.run.route")(function* (
  config: MemoryCampaignConfig | undefined,
) {
  if (config === undefined) {
    return { label: "openrouter", route: { kind: "openrouter" } } satisfies MemoryBenchRoute;
  }

  const routed = yield* campaignRoute(config);

  return yield* Either.match(routed, {
    onLeft: (halt) =>
      new MemoryBenchRunStoppedError({
        message: `the ${config.route} route is unavailable: ${halt.kind} on ${halt.provider}, ${halt.message}`,
      }),
    onRight: (route) =>
      Effect.succeed({ label: memoryBenchRouteLabel(config), route } satisfies MemoryBenchRoute),
  });
});

interface ResumedCostTotalsOptions {
  readonly benchmark: MemoryBenchmark;
  readonly outDir: string;
}

const resumedCostTotals = Effect.fn("evals.memory.bench.run.resume")(function* ({
  benchmark,
  outDir,
}: ResumedCostTotalsOptions) {
  const fileSystem = yield* FileSystem.FileSystem;

  if (!(yield* fileSystem.exists(outDir))) {
    return MEMORY_BENCH_ZERO_COST_TOTALS;
  }

  const artifacts = yield* readMemoryBenchArtifacts(outDir);

  return Array.reduce(
    Array.filter(artifacts, (artifact) => artifact.benchmark === benchmark),
    MEMORY_BENCH_ZERO_COST_TOTALS,
    (totals, artifact) => addMemoryBenchCost(totals, artifact.costUsd),
  );
});

export interface RunMemoryBenchmarkOptions<R> {
  readonly benchmark: MemoryBenchmark;
  readonly capUsd?: number | undefined;
  readonly concurrency?: number | undefined;
  readonly dataDir: string;
  readonly limit?: number | undefined;
  readonly outDir: string;
  readonly route: MemoryBenchRoute;
  readonly steps: MemoryBenchRunSteps<R>;
  readonly tier: MemoryBenchTier;
}

export const runMemoryBenchmark = Effect.fn("evals.memory.bench.run")(function* <R>({
  benchmark,
  capUsd,
  concurrency,
  dataDir,
  limit,
  outDir,
  route,
  steps,
  tier,
}: RunMemoryBenchmarkOptions<R>) {
  const path = yield* Path.Path;

  const judge = yield* memoryBenchJudgeModelMetadata.pipe(
    Effect.catchTag(
      "ConfigError",
      () =>
        new MemoryBenchRunStoppedError({
          message:
            "AI_MEMORY_JUDGE_MODEL is unset: pin the benchmark judge before a bench-run so every case is graded by the same model",
        }),
    ),
  );
  const answer = yield* memoryBenchAnswerModelMetadata;
  const cap = capUsd ?? (yield* memoryBenchCostCapUsdConfig);
  const cases = yield* steps.load({ benchmark, dataDir, only: yield* benchCaseSelectors, tier });
  const selected = limit === undefined ? cases : Array.take(cases, limit);
  const groups = memoryBenchCaseGroups(selected);
  const context = {
    answerModel: answer.model,
    benchmark,
    budget: yield* makeMemoryEvalModelCallBudget(),
    cache: yield* steps.makeCache({ cacheDir: path.join(outDir, MEMORY_BENCH_CACHE_DIRECTORY) }),
    capUsd: cap,
    concurrency: memoryBenchConcurrency(concurrency),
    costCap: yield* makeMemoryBenchCostCap({
      capUsd: cap,
      totals: yield* resumedCostTotals({ benchmark, outDir }),
    }),
    halt: yield* makeMemoryEvalHalt(),
    judgeModel: judge.model,
    outDir,
    progress: yield* makeEvalProgress(`bench-run ${benchmark}`, selected.length),
    retrievalMode: yield* benchRetrievalMode,
    route: route.route,
    routeLabel: route.label,
    steps,
    tier,
  } satisfies MemoryBenchRunContext<R>;
  const stateRef = yield* Ref.make(MEMORY_BENCH_INITIAL_RUN_STATE);

  yield* removeMemoryBenchStop({ benchmark, outDir });
  yield* Effect.forEach(
    groups,
    (group) => runMemoryBenchGroup({ context, group, state: stateRef }),
    {
      concurrency: context.concurrency,
      discard: true,
    },
  );

  const state = yield* Ref.get(stateRef);
  const trailing = yield* memoryBenchStop({ context, nextCaseId: null, state });
  const stop = Option.orElse(state.stop, () => trailing);

  if (Option.isSome(stop)) {
    const written = yield* writeMemoryBenchStop({
      outDir,
      stop: { ...stop.value, casesCompleted: state.completed.length },
    });

    return yield* new MemoryBenchRunStoppedError({
      message: `bench-run ${benchmark} stopped after ${written.casesCompleted} cases: ${written.reason}`,
    });
  }

  const totals = yield* context.costCap.totals;

  return {
    mode: "bench-run" as const,
    answerModel: context.answerModel,
    benchmark,
    capUsd: cap,
    cases: selected.length,
    completed: state.completed.length,
    concurrency: context.concurrency,
    costUsd: totals.costUsd,
    groups: groups.length,
    judgeModel: context.judgeModel,
    outDir,
    retrievalMode: context.retrievalMode,
    route: context.routeLabel,
    skipped: state.skipped.length,
    tier,
  };
});
