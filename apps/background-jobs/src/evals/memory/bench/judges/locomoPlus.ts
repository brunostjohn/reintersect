import type { MemoryBenchJudgement, MemoryBenchQuestion } from "#evals/memory/bench/types";
import { Effect, Schema } from "effect";
import { locomoPlusJudgePrompt } from "#evals/memory/bench/judgePrompts";
import { generateMemoryBenchJudgement } from "#evals/memory/bench/judges/model";

const LocomoPlusJudgeSchema = Schema.Struct({
  label: Schema.Literal("correct", "wrong"),
  reason: Schema.String,
});

export interface JudgeLocomoPlusOptions {
  readonly answer: string;
  readonly evidence: string;
  readonly question: MemoryBenchQuestion;
  readonly retrievalRecall: number | null;
}

export const judgeLocomoPlus = Effect.fn("evals.memory.bench.judge.locomoPlus")(function* ({
  answer,
  evidence,
  question,
  retrievalRecall,
}: JudgeLocomoPlusOptions) {
  const judged = yield* generateMemoryBenchJudgement({
    benchmark: "locomo-plus",
    prompt: locomoPlusJudgePrompt({ evidence, prediction: answer }),
    schema: LocomoPlusJudgeSchema,
  });

  return {
    bleu1: null,
    f1: null,
    label: judged.value.label,
    questionId: question.id,
    retrievalRecall,
    score: judged.value.label === "correct" ? 1 : 0,
    usage: judged.usage,
  } satisfies MemoryBenchJudgement;
});
