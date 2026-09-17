import type { GenerationObservability } from "#ai/generationObservability";
import type { MemoryBenchmark } from "#evals/memory/bench/types";
import { Config, Duration, Effect, type Schema } from "effect";
import { generateObject, REASONING_EFFORTS, type ReasoningEffort } from "#ai";
import { withModelRetry } from "#ai/modelResilience";
import { MEMORY_BENCH_JUDGE_PROMPT_VERSION } from "#evals/memory/bench/judgePrompts";
import {
  MEMORY_EVAL_MALFORMED_OUTPUT_RETRY,
  MEMORY_EVAL_MODEL_RETRY,
} from "#evals/memory/runs/modelCallBudget";
import { memoryEvalModelUsage } from "#evals/memory/runs/usage";

const JUDGE_TIMEOUT = Duration.minutes(2);
const JUDGE_MAX_OUTPUT_TOKENS = 4000;

const judgeModel = Config.string("AI_MEMORY_JUDGE_MODEL");

const judgeReasoning = Config.literal(...REASONING_EFFORTS)("AI_MEMORY_JUDGE_REASONING").pipe(
  Config.withDefault("low"),
);

export const memoryBenchJudgeModelMetadata = Effect.all({
  model: judgeModel,
  reasoningEffort: judgeReasoning,
});

interface JudgeObservabilityOptions {
  readonly benchmark: MemoryBenchmark;
  readonly reasoningEffort: ReasoningEffort;
}

const judgeObservability = ({
  benchmark,
  reasoningEffort,
}: JudgeObservabilityOptions): GenerationObservability => ({
  spanName: "memory_bench_judge",
  prompt: { name: `memory-bench-judge-${benchmark}`, version: MEMORY_BENCH_JUDGE_PROMPT_VERSION },
  properties: {
    feature: "memory_bench_judge",
    memory_benchmark: benchmark,
    reasoning_effort: reasoningEffort,
  },
});

export interface MemoryBenchJudgeCallOptions<A, I extends Record<string, unknown>, R> {
  readonly benchmark: MemoryBenchmark;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I, R>;
}

export const generateMemoryBenchJudgement = Effect.fn("evals.memory.bench.judge")(function* <
  A,
  I extends Record<string, unknown>,
  R,
>({ benchmark, prompt, schema }: MemoryBenchJudgeCallOptions<A, I, R>) {
  const { model, reasoningEffort } = yield* memoryBenchJudgeModelMetadata;

  const generated = yield* generateObject({
    model,
    prompt,
    schema,
    reasoningEffort,
    maxOutputTokens: JUDGE_MAX_OUTPUT_TOKENS,
    observability: judgeObservability({ benchmark, reasoningEffort }),
  }).pipe(
    Effect.retry(MEMORY_EVAL_MALFORMED_OUTPUT_RETRY),
    withModelRetry({ timeout: JUDGE_TIMEOUT, schedule: MEMORY_EVAL_MODEL_RETRY }),
  );

  return {
    model,
    usage: memoryEvalModelUsage(generated.usage, generated.costUsd),
    value: generated.value,
  };
});
