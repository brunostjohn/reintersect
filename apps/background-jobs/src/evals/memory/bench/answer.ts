import type { GenerationObservability } from "#ai/generationObservability";
import type {
  MemoryBenchmark,
  MemoryBenchName,
  MemoryBenchPerson,
  MemoryBenchQuestion,
  MemoryBenchRelation,
  MemoryBenchRetrievedMemory,
} from "#evals/memory/bench/types";
import { Config, Duration, Effect, type Record } from "effect";
import { generateText, REASONING_EFFORTS, type ReasoningEffort } from "#ai";
import { openRouterCostUsd } from "#ai/generationObservability";
import { withModelRetry } from "#ai/modelResilience";
import {
  MEMORY_BENCH_ANSWER_PROMPT_VERSION,
  memoryBenchAnswerPrompt,
  renderMemoryBenchMemories,
} from "#evals/memory/bench/answerPrompts";
import { MEMORY_EVAL_MODEL_RETRY } from "#evals/memory/runs/modelCallBudget";
import { memoryEvalModelUsage } from "#evals/memory/runs/usage";

const DEFAULT_MEMORY_BENCH_ANSWER_MODEL = "openai/gpt-5.6-luna";

const ANSWER_TIMEOUT = Duration.minutes(2);

const answerModel = Config.string("AI_MEMORY_BENCH_ANSWER_MODEL").pipe(
  Config.withDefault(DEFAULT_MEMORY_BENCH_ANSWER_MODEL),
);

const answerReasoning = Config.literal(...REASONING_EFFORTS)(
  "AI_MEMORY_BENCH_ANSWER_REASONING",
).pipe(Config.withDefault("medium"));

export const memoryBenchAnswerModelMetadata = Effect.all({
  model: answerModel,
  reasoningEffort: answerReasoning,
});

interface AnswerObservabilityOptions {
  readonly benchmark: MemoryBenchmark;
  readonly reasoningEffort: ReasoningEffort;
}

const answerObservability = ({
  benchmark,
  reasoningEffort,
}: AnswerObservabilityOptions): GenerationObservability => ({
  spanName: "memory_bench_answer",
  prompt: { name: `memory-bench-answer-${benchmark}`, version: MEMORY_BENCH_ANSWER_PROMPT_VERSION },
  properties: {
    feature: "memory_bench_answer",
    memory_benchmark: benchmark,
    reasoning_effort: reasoningEffort,
  },
});

export interface MemoryBenchAnswerOptions {
  readonly benchmark: MemoryBenchmark;
  readonly names?: ReadonlyArray<MemoryBenchName>;
  readonly people: ReadonlyArray<MemoryBenchPerson>;
  readonly question: MemoryBenchQuestion;
  readonly relations?: ReadonlyArray<MemoryBenchRelation>;
  readonly retrieved: ReadonlyArray<MemoryBenchRetrievedMemory>;
  readonly sessionDates?: Record.ReadonlyRecord<string, Date> | undefined;
}

export const answerMemoryBenchQuestion = Effect.fn("evals.memory.bench.answer")(function* ({
  benchmark,
  names = [],
  people,
  question,
  relations = [],
  retrieved,
  sessionDates = {},
}: MemoryBenchAnswerOptions) {
  const { model, reasoningEffort } = yield* memoryBenchAnswerModelMetadata;

  const memoryBlock = renderMemoryBenchMemories({ names, relations, retrieved, sessionDates });
  const prompt = memoryBenchAnswerPrompt({ benchmark, memoryBlock, people, question });
  const [elapsed, response] = yield* Effect.timed(
    generateText({
      model,
      prompt,
      reasoningEffort,
      observability: answerObservability({ benchmark, reasoningEffort }),
    }).pipe(withModelRetry({ timeout: ANSWER_TIMEOUT, schedule: MEMORY_EVAL_MODEL_RETRY })),
  );

  return {
    answer: response.text.trim(),
    contextChars: memoryBlock.length,
    durationMs: Duration.toMillis(elapsed),
    model,
    promptVersion: MEMORY_BENCH_ANSWER_PROMPT_VERSION,
    reasoningEffort,
    usage: memoryEvalModelUsage(response.usage, openRouterCostUsd(response.content)),
  };
});
