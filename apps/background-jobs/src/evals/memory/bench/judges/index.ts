import type {
  MemoryBenchJudgement,
  MemoryBenchmark,
  MemoryBenchQuestion,
} from "#evals/memory/bench/types";
import { Effect, Match } from "effect";
import { judgeLocomo } from "#evals/memory/bench/judges/locomo";
import { judgeLocomoPlus } from "#evals/memory/bench/judges/locomoPlus";

export interface JudgeMemoryBenchAnswerOptions {
  readonly answer: string;
  readonly benchmark: MemoryBenchmark;
  readonly evidenceText: string;
  readonly question: MemoryBenchQuestion;
  readonly retrievalRecall: number | null;
}

export const judgeMemoryBenchAnswer = ({
  answer,
  benchmark,
  evidenceText,
  question,
  retrievalRecall,
}: JudgeMemoryBenchAnswerOptions) =>
  Match.value(benchmark).pipe(
    Match.when("locomo", () =>
      judgeLocomo({ answer, benchmark: "locomo", question, retrievalRecall }),
    ),
    Match.when("locomo-plus", () =>
      judgeLocomoPlus({ answer, evidence: evidenceText, question, retrievalRecall }),
    ),
    Match.when("workplace", () =>
      judgeLocomo({ answer, benchmark: "workplace", question, retrievalRecall }),
    ),
    Match.exhaustive,
    Effect.map((judgement): MemoryBenchJudgement => judgement),
  );
