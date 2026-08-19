import type { Response } from "@effect/ai";
import { Array, Option, pipe } from "effect";

export interface DecisionModelUsage {
  calls: number;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  reasoningTokens: number | null;
  cachedInputTokens: number | null;
}

const sumNullableNumbers = (values: readonly (number | null)[]) =>
  pipe(
    values,
    Array.reduce(Option.some(0), (total, value) =>
      value === null ? Option.none() : Option.map(total, (sum) => sum + value),
    ),
    Option.getOrNull,
  );

export const modelResponseUsage = (
  usage: Response.Usage,
  costUsd: number | null,
): DecisionModelUsage => ({
  calls: 1,
  costUsd,
  inputTokens: usage.inputTokens ?? null,
  outputTokens: usage.outputTokens ?? null,
  totalTokens: usage.totalTokens ?? null,
  reasoningTokens: usage.reasoningTokens ?? null,
  cachedInputTokens: usage.cachedInputTokens ?? null,
});

export const combineDecisionModelUsage = (
  usages: readonly DecisionModelUsage[],
): DecisionModelUsage => ({
  calls: pipe(
    usages,
    Array.reduce(0, (total, usage) => total + usage.calls),
  ),
  costUsd: sumNullableNumbers(Array.map(usages, (usage) => usage.costUsd)),
  inputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.inputTokens)),
  outputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.outputTokens)),
  totalTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.totalTokens)),
  reasoningTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.reasoningTokens)),
  cachedInputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.cachedInputTokens)),
});
