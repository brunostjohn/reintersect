import type { ProductionExtractRecord } from "#evals/memory/production/schemas";
import { describe, expect, it } from "@effect/vitest";
import {
  productionExtractSummary,
  summarizeProductionExtract,
} from "#evals/memory/production/extractSummary";

interface RecordOptions {
  readonly windowId: string;
  readonly memoryCount: number;
  readonly costUsd: number | null;
  readonly inputTokens: number;
  readonly cacheReadTokens: number;
  readonly exclusive: boolean;
  readonly error?: string;
}

const record = ({
  windowId,
  memoryCount,
  costUsd,
  inputTokens,
  cacheReadTokens,
  exclusive,
  error,
}: RecordOptions): ProductionExtractRecord => ({
  windowId,
  sourceKind: windowId.startsWith("c") ? "coding_session" : "connector",
  model: "openai/gpt-6-luna",
  answeredModel: error === undefined ? "openai/gpt-6-luna" : null,
  reasoning: "low",
  promptVersion: "v",
  wire: null,
  decodeOk: true,
  memoryCount,
  wireMemoryCount: memoryCount,
  validationIssues: 0,
  usage: {
    inputTokens,
    outputTokens: 100,
    reasoningTokens: 10,
    cacheReadTokens,
    cacheWriteTokens: 0,
    cacheReportingExclusive: exclusive,
  },
  costUsd,
  durationMs: 1000,
  error: error ?? null,
  writtenAt: "2026-10-12T00:00:00.000Z",
});

describe("summarizeProductionExtract", () => {
  const records = [
    record({
      windowId: "c1",
      memoryCount: 0,
      costUsd: 0.01,
      inputTokens: 1000,
      cacheReadTokens: 800,
      exclusive: false,
    }),
    record({
      windowId: "c2",
      memoryCount: 3,
      costUsd: 0.03,
      inputTokens: 200,
      cacheReadTokens: 800,
      exclusive: true,
    }),
    record({
      windowId: "x1",
      memoryCount: 1,
      costUsd: null,
      inputTokens: 500,
      cacheReadTokens: 0,
      exclusive: false,
    }),
    record({
      windowId: "x2",
      memoryCount: 0,
      costUsd: null,
      inputTokens: 0,
      cacheReadTokens: 0,
      exclusive: false,
      error: "AiError",
    }),
  ];

  it("reports the empty rate over completed windows only", () => {
    const summary = summarizeProductionExtract(records);

    expect(summary.completed).toBe(3);
    expect(summary.failed).toBe(1);
    expect(summary.emptyRate).toBe(1 / 3);
    expect(summary.memories).toBe(4);
  });

  it("adds cache reads back to the prompt when the provider reports them exclusively", () => {
    const summary = summarizeProductionExtract(records);

    expect(summary.tokens.prompt.total).toBe(1000 + 1000 + 500);
    expect(summary.cacheHitRate).toBe(1600 / 2500);
  });

  it("counts unpriced calls instead of treating them as free", () => {
    const summary = summarizeProductionExtract(records);

    expect(summary.costUsd).toBeCloseTo(0.04);
    expect(summary.unpricedCalls).toBe(1);
  });

  it("splits by source kind and lists failures by window", () => {
    const summary = productionExtractSummary(records);

    expect(Object.keys(summary.byKind).sort()).toStrictEqual(["coding_session", "connector"]);
    expect(summary.failures).toStrictEqual([
      { windowId: "x2", sourceKind: "connector", error: "AiError" },
    ]);
  });
});
