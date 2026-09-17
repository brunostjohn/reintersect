import type { MemoryModelCallRecord } from "#memory/types";
import { Array, Option, pipe, Schema } from "effect";

export const MemoryEvalUsageSchema = Schema.Struct({
  calls: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  inputTokens: Schema.NullOr(Schema.Number),
  outputTokens: Schema.NullOr(Schema.Number),
  totalTokens: Schema.NullOr(Schema.Number),
  reasoningTokens: Schema.NullOr(Schema.Number),
  cachedInputTokens: Schema.NullOr(Schema.Number),
});

export interface MemoryEvalUsageSource {
  readonly inputTokens?: number | undefined;
  readonly outputTokens?: number | undefined;
  readonly totalTokens?: number | undefined;
  readonly reasoningTokens?: number | undefined;
  readonly cachedInputTokens?: number | undefined;
  readonly cacheReadInputTokens?: number | undefined;
}

export interface MemoryEvalUsage {
  readonly calls: number;
  readonly costUsd: number | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly totalTokens: number | null;
  readonly reasoningTokens: number | null;
  readonly cachedInputTokens: number | null;
}

const sumNullableNumbers = (values: ReadonlyArray<number | null>) =>
  pipe(
    values,
    Array.reduce(Option.some(0), (total, value) =>
      value === null ? Option.none() : Option.map(total, (sum) => sum + value),
    ),
    Option.getOrNull,
  );

export const combineMemoryEvalUsage = (
  usages: ReadonlyArray<MemoryEvalUsage>,
): MemoryEvalUsage => ({
  calls: Array.reduce(usages, 0, (total, usage) => total + usage.calls),
  costUsd: sumNullableNumbers(Array.map(usages, (usage) => usage.costUsd)),
  inputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.inputTokens)),
  outputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.outputTokens)),
  totalTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.totalTokens)),
  reasoningTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.reasoningTokens)),
  cachedInputTokens: sumNullableNumbers(Array.map(usages, (usage) => usage.cachedInputTokens)),
});

export const MEMORY_EVAL_ZERO_USAGE = combineMemoryEvalUsage([]);

export const memoryEvalModelUsage = (
  usage: MemoryEvalUsageSource,
  costUsd: number | null,
): MemoryEvalUsage => ({
  calls: 1,
  costUsd,
  inputTokens: usage.inputTokens ?? null,
  outputTokens: usage.outputTokens ?? null,
  totalTokens: usage.totalTokens ?? null,
  reasoningTokens: usage.reasoningTokens ?? null,
  cachedInputTokens: usage.cachedInputTokens ?? usage.cacheReadInputTokens ?? null,
});

export const memoryEvalUsageFromCalls = (calls: ReadonlyArray<MemoryModelCallRecord>) =>
  combineMemoryEvalUsage(
    Array.map(calls, (record) => memoryEvalModelUsage(record.usage, record.costUsd)),
  );
