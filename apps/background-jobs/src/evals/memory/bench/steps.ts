import type { Effect } from "effect";
import type { MemoryBenchCostCap } from "#evals/memory/bench/costCap";
import type { MemoryBenchExtractionCache } from "#evals/memory/bench/ingest/index";
import type { MemoryBenchmark, MemoryBenchTier } from "#evals/memory/bench/types";
import type { MemoryEvalHalt } from "#evals/memory/runs/halt";
import type { MemoryEvalModelCallBudget } from "#evals/memory/runs/modelCallBudget";
import type { EvalProgress } from "#evals/progress";
import type { MemoryModelRoute } from "#memory/types";
import { answerMemoryBenchQuestion } from "#evals/memory/bench/answer";
import {
  cleanupMemoryBenchBase,
  cleanupMemoryBenchCase,
  ingestMemoryBenchCue,
  ingestMemoryBenchmarkCase,
  makeMemoryBenchExtractionCache,
  prepareMemoryBenchBase,
  prepareMemoryBenchCase,
  prepareMemoryBenchCueSession,
  retractMemoryBenchCue,
  retrieveMemoryBenchContext,
} from "#evals/memory/bench/ingest/index";
import { judgeMemoryBenchAnswer } from "#evals/memory/bench/judges/index";
import { loadMemoryBenchmarkCases } from "#evals/memory/bench/loaders/index";

type MemoryBenchStep<F extends (options: never) => Effect.Effect<unknown, unknown, unknown>, R> = (
  options: Parameters<F>[0],
) => Effect.Effect<Effect.Effect.Success<ReturnType<F>>, Effect.Effect.Error<ReturnType<F>>, R>;

export type MemoryBenchStepRequirements =
  | Effect.Effect.Context<ReturnType<typeof answerMemoryBenchQuestion>>
  | Effect.Effect.Context<ReturnType<typeof cleanupMemoryBenchBase>>
  | Effect.Effect.Context<ReturnType<typeof cleanupMemoryBenchCase>>
  | Effect.Effect.Context<ReturnType<typeof ingestMemoryBenchCue>>
  | Effect.Effect.Context<ReturnType<typeof ingestMemoryBenchmarkCase>>
  | Effect.Effect.Context<ReturnType<typeof judgeMemoryBenchAnswer>>
  | Effect.Effect.Context<ReturnType<typeof loadMemoryBenchmarkCases>>
  | Effect.Effect.Context<ReturnType<typeof makeMemoryBenchExtractionCache>>
  | Effect.Effect.Context<ReturnType<typeof prepareMemoryBenchBase>>
  | Effect.Effect.Context<ReturnType<typeof prepareMemoryBenchCase>>
  | Effect.Effect.Context<ReturnType<typeof prepareMemoryBenchCueSession>>
  | Effect.Effect.Context<ReturnType<typeof retractMemoryBenchCue>>
  | Effect.Effect.Context<ReturnType<typeof retrieveMemoryBenchContext>>;

export interface MemoryBenchRunSteps<R> {
  readonly answer: MemoryBenchStep<typeof answerMemoryBenchQuestion, R>;
  readonly cleanup: MemoryBenchStep<typeof cleanupMemoryBenchCase, R>;
  readonly cleanupBase: MemoryBenchStep<typeof cleanupMemoryBenchBase, R>;
  readonly ingest: MemoryBenchStep<typeof ingestMemoryBenchmarkCase, R>;
  readonly ingestCue: MemoryBenchStep<typeof ingestMemoryBenchCue, R>;
  readonly judge: MemoryBenchStep<typeof judgeMemoryBenchAnswer, R>;
  readonly load: MemoryBenchStep<typeof loadMemoryBenchmarkCases, R>;
  readonly makeCache: MemoryBenchStep<typeof makeMemoryBenchExtractionCache, R>;
  readonly prepare: MemoryBenchStep<typeof prepareMemoryBenchCase, R>;
  readonly prepareBase: MemoryBenchStep<typeof prepareMemoryBenchBase, R>;
  readonly prepareCue: MemoryBenchStep<typeof prepareMemoryBenchCueSession, R>;
  readonly retractCue: MemoryBenchStep<typeof retractMemoryBenchCue, R>;
  readonly retrieve: MemoryBenchStep<typeof retrieveMemoryBenchContext, R>;
}

export const MEMORY_BENCH_RUN_STEPS: MemoryBenchRunSteps<MemoryBenchStepRequirements> = {
  answer: answerMemoryBenchQuestion,
  cleanup: cleanupMemoryBenchCase,
  cleanupBase: cleanupMemoryBenchBase,
  ingest: ingestMemoryBenchmarkCase,
  ingestCue: ingestMemoryBenchCue,
  judge: judgeMemoryBenchAnswer,
  load: loadMemoryBenchmarkCases,
  makeCache: makeMemoryBenchExtractionCache,
  prepare: prepareMemoryBenchCase,
  prepareBase: prepareMemoryBenchBase,
  prepareCue: prepareMemoryBenchCueSession,
  retractCue: retractMemoryBenchCue,
  retrieve: retrieveMemoryBenchContext,
};

export interface MemoryBenchRunContext<R> {
  readonly answerModel: string;
  readonly benchmark: MemoryBenchmark;
  readonly budget: MemoryEvalModelCallBudget;
  readonly cache: MemoryBenchExtractionCache;
  readonly capUsd: number;
  readonly concurrency: number;
  readonly costCap: MemoryBenchCostCap;
  readonly halt: MemoryEvalHalt;
  readonly judgeModel: string;
  readonly outDir: string;
  readonly progress: EvalProgress;
  readonly retrievalMode: "hybrid" | "keyword";
  readonly route: MemoryModelRoute;
  readonly routeLabel: string;
  readonly steps: MemoryBenchRunSteps<R>;
  readonly tier: MemoryBenchTier;
}
