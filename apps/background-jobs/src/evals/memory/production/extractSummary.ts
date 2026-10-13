import type { ProductionExtractRecord } from "#evals/memory/production/schemas";
import { Array, Option, Order, pipe, Record } from "effect";
import { percentile, sumOf } from "#evals/memory/runs/latency";

const P50 = 0.5;

const P90 = 0.9;

export const productionRatio = (numerator: number, denominator: number) =>
  denominator === 0 ? null : numerator / denominator;

const present = (
  records: ReadonlyArray<ProductionExtractRecord>,
  read: (record: ProductionExtractRecord) => number | null,
) => Array.filterMap(records, (record) => Option.fromNullable(read(record)));

const promptTokens = ({ usage }: ProductionExtractRecord) =>
  usage.inputTokens === null
    ? null
    : usage.inputTokens +
      (usage.cacheReportingExclusive === true
        ? (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0)
        : 0);

const tokenStats = (values: ReadonlyArray<number>) => ({
  total: sumOf(values, (value) => value),
  p50: percentile(values, P50),
  p90: percentile(values, P90),
});

const distinct = (values: ReadonlyArray<string | null>) =>
  pipe(Array.filterMap(values, Option.fromNullable), Array.dedupe, Array.sort(Order.string));

export const summarizeProductionExtract = (records: ReadonlyArray<ProductionExtractRecord>) => {
  const completed = Array.filter(records, ({ error }) => error === null);
  const costUsd = sumOf(completed, (record) => record.costUsd ?? 0);
  const prompt = present(completed, promptTokens);
  const cacheRead = present(completed, ({ usage }) => usage.cacheReadTokens);

  return {
    windows: records.length,
    completed: completed.length,
    failed: records.length - completed.length,
    decodeFailures: Array.filter(completed, ({ decodeOk }) => !decodeOk).length,
    emptyRate: productionRatio(
      Array.filter(completed, ({ memoryCount }) => memoryCount === 0).length,
      completed.length,
    ),
    memories: sumOf(completed, ({ memoryCount }) => memoryCount),
    wireMemories: sumOf(completed, ({ wireMemoryCount }) => wireMemoryCount),
    costUsd,
    unpricedCalls: Array.filter(completed, (record) => record.costUsd === null).length,
    costPerWindowUsd: productionRatio(costUsd, completed.length),
    tokens: {
      prompt: tokenStats(prompt),
      output: tokenStats(present(completed, ({ usage }) => usage.outputTokens)),
      reasoning: sumOf(
        present(completed, ({ usage }) => usage.reasoningTokens),
        (value) => value,
      ),
      cacheRead: sumOf(cacheRead, (value) => value),
      cacheWrite: sumOf(
        present(completed, ({ usage }) => usage.cacheWriteTokens),
        (value) => value,
      ),
    },
    cacheHitRate: productionRatio(
      sumOf(cacheRead, (value) => value),
      sumOf(prompt, (value) => value),
    ),
    durationMs: {
      p50: percentile(
        present(completed, ({ durationMs }) => durationMs),
        P50,
      ),
      p90: percentile(
        present(completed, ({ durationMs }) => durationMs),
        P90,
      ),
    },
    models: distinct(Array.map(completed, ({ answeredModel }) => answeredModel)),
    reasoning: distinct(Array.map(completed, ({ reasoning }) => reasoning)),
    promptVersions: distinct(Array.map(completed, ({ promptVersion }) => promptVersion)),
  };
};

export const productionExtractSummary = (records: ReadonlyArray<ProductionExtractRecord>) => ({
  overall: summarizeProductionExtract(records),
  byKind: Record.map(
    Array.groupBy(records, ({ sourceKind }) => sourceKind),
    summarizeProductionExtract,
  ),
  failures: Array.filterMap(records, ({ windowId, sourceKind, error }) =>
    Option.map(Option.fromNullable(error), (reason) => ({ windowId, sourceKind, error: reason })),
  ),
});
