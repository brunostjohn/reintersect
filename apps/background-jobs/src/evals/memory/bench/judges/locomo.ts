import type { MemoryBenchJudgement, MemoryBenchQuestion } from "#evals/memory/bench/types";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import {
  LOCOMO_ADVERSARIAL_CATEGORY,
  LOCOMO_MULTI_HOP_CATEGORY,
} from "#evals/memory/bench/categories";
import { locomoJudgePrompt } from "#evals/memory/bench/judgePrompts";
import { generateMemoryBenchJudgement } from "#evals/memory/bench/judges/model";
import { MEMORY_EVAL_ZERO_USAGE } from "#evals/memory/runs/usage";

const COMMA_PATTERN = /,/gu;
const ASCII_PUNCTUATION_PATTERN = /[!-/:-@[-`{-~]/gu;
const ARTICLE_PATTERN = /\b(?:a|an|the|and)\b/gu;
const WHITESPACE_PATTERN = /\s+/gu;
const ANSWER_SEPARATOR_PATTERN = /[,;]/u;

const LOCOMO_ABSTENTION_PHRASES = ["no information available", "not mentioned"] as const;

export const normalizeLocomoAnswer = (value: string) =>
  value
    .replace(COMMA_PATTERN, "")
    .toLowerCase()
    .replace(ASCII_PUNCTUATION_PATTERN, "")
    .replace(ARTICLE_PATTERN, " ")
    .replace(WHITESPACE_PATTERN, " ")
    .trim();

const locomoTokens = (value: string) =>
  pipe(
    normalizeLocomoAnswer(value).split(" "),
    Array.filter((token) => token.length > 0),
  );

const tokenCounts = (tokens: ReadonlyArray<string>) =>
  Array.reduce(tokens, HashMap.empty<string, number>(), (counts, token) =>
    HashMap.modifyAt(counts, token, (current) =>
      Option.some(Option.getOrElse(current, () => 0) + 1),
    ),
  );

const countOf = (counts: HashMap.HashMap<string, number>, token: string) =>
  Option.getOrElse(HashMap.get(counts, token), () => 0);

const clippedOverlap = (
  predictionCounts: HashMap.HashMap<string, number>,
  truthCounts: HashMap.HashMap<string, number>,
) =>
  Array.reduce(
    HashMap.toEntries(predictionCounts),
    0,
    (total, [token, count]) => total + Math.min(count, countOf(truthCounts, token)),
  );

export interface LocomoScoreOptions {
  readonly groundTruth: string;
  readonly prediction: string;
}

export const locomoF1Score = ({ groundTruth, prediction }: LocomoScoreOptions) => {
  const predictionTokens = locomoTokens(prediction);
  const truthTokens = locomoTokens(groundTruth);
  const shared = clippedOverlap(tokenCounts(predictionTokens), tokenCounts(truthTokens));

  if (shared === 0) {
    return 0;
  }

  const precision = shared / predictionTokens.length;
  const recall = shared / truthTokens.length;

  return (2 * precision * recall) / (precision + recall);
};

const splitAnswers = (value: string) =>
  pipe(
    value.split(ANSWER_SEPARATOR_PATTERN),
    Array.map((part) => part.trim()),
    Array.filter((part) => part.length > 0),
  );

export const locomoMultiAnswerF1 = ({ groundTruth, prediction }: LocomoScoreOptions) => {
  const predictions = splitAnswers(prediction);
  const truths = splitAnswers(groundTruth);

  if (Array.isEmptyReadonlyArray(truths)) {
    return 0;
  }

  return (
    Array.reduce(
      truths,
      0,
      (total, truth) =>
        total +
        Array.reduce(predictions, 0, (best, part) =>
          Math.max(best, locomoF1Score({ groundTruth: truth, prediction: part })),
        ),
    ) / truths.length
  );
};

export const locomoBleu1 = ({ groundTruth, prediction }: LocomoScoreOptions) => {
  const predictionTokens = locomoTokens(prediction);
  const truthTokens = locomoTokens(groundTruth);

  if (Array.isEmptyReadonlyArray(predictionTokens) || Array.isEmptyReadonlyArray(truthTokens)) {
    return 0;
  }

  const precision =
    clippedOverlap(tokenCounts(predictionTokens), tokenCounts(truthTokens)) /
    predictionTokens.length;
  const brevityPenalty =
    predictionTokens.length >= truthTokens.length
      ? 1
      : Math.exp(1 - truthTokens.length / predictionTokens.length);

  return brevityPenalty * precision;
};

export const locomoAbstains = (prediction: string) => {
  const lowered = prediction.toLowerCase();

  return Array.some(LOCOMO_ABSTENTION_PHRASES, (phrase) => lowered.includes(phrase));
};

const LocomoJudgeSchema = Schema.Struct({ label: Schema.Literal("CORRECT", "WRONG") });

interface BestOverAnswersOptions {
  readonly answers: ReadonlyArray<string>;
  readonly prediction: string;
  readonly score: (options: LocomoScoreOptions) => number;
}

const bestOverAnswers = ({ answers, prediction, score }: BestOverAnswersOptions) =>
  Array.reduce(answers, 0, (best, groundTruth) =>
    Math.max(best, score({ groundTruth, prediction })),
  );

const locomoLexicalScores = ({
  answer,
  question,
}: {
  readonly answer: string;
  readonly question: MemoryBenchQuestion;
}) => {
  const joined = Array.join(question.answers, "; ");

  if (question.category === LOCOMO_MULTI_HOP_CATEGORY) {
    return {
      bleu1: locomoBleu1({ groundTruth: joined, prediction: answer }),
      f1: locomoMultiAnswerF1({ groundTruth: joined, prediction: answer }),
    };
  }

  return {
    bleu1: bestOverAnswers({ answers: question.answers, prediction: answer, score: locomoBleu1 }),
    f1: bestOverAnswers({
      answers: question.answers,
      prediction: answer,
      score: locomoF1Score,
    }),
  };
};

export interface JudgeLocomoOptions {
  readonly answer: string;
  readonly benchmark: "locomo" | "workplace";
  readonly question: MemoryBenchQuestion;
  readonly retrievalRecall: number | null;
}

export const judgeLocomo = Effect.fn("evals.memory.bench.judge.locomo")(function* ({
  answer,
  benchmark,
  question,
  retrievalRecall,
}: JudgeLocomoOptions) {
  if (question.category === LOCOMO_ADVERSARIAL_CATEGORY) {
    const abstained = locomoAbstains(answer);

    return {
      bleu1: null,
      f1: null,
      label: abstained ? "CORRECT" : "WRONG",
      questionId: question.id,
      retrievalRecall,
      score: abstained ? 1 : 0,
      usage: MEMORY_EVAL_ZERO_USAGE,
    } satisfies MemoryBenchJudgement;
  }

  const { bleu1, f1 } = locomoLexicalScores({ answer, question });
  const judged = yield* generateMemoryBenchJudgement({
    benchmark,
    prompt: locomoJudgePrompt({
      goldAnswer: Array.join(question.answers, "; "),
      prediction: answer,
      question: question.question,
    }),
    schema: LocomoJudgeSchema,
  });

  return {
    bleu1,
    f1,
    label: judged.value.label,
    questionId: question.id,
    retrievalRecall,
    score: judged.value.label === "CORRECT" ? 1 : 0,
    usage: judged.usage,
  } satisfies MemoryBenchJudgement;
});
