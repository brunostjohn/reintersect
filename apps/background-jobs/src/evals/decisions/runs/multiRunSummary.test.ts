import type { DecisionModelUsage } from "#decisions/modelUsage";
import { describe, expect, it } from "vitest";
import { type JudgedRun, summarizeGradedRuns } from "#evals/decisions/runs/multiRunSummary";

const usage = (calls: number, costUsd: number): DecisionModelUsage => ({
  calls,
  costUsd,
  inputTokens: calls * 100,
  outputTokens: calls * 20,
  totalTokens: calls * 120,
  reasoningTokens: 0,
  cachedInputTokens: 0,
});

const judgedRun = (run: number, decisionAccuracy: number, judgeFailures: number): JudgedRun => ({
  run,
  decisionAccuracy,
  judgeFailures,
  missingResults: run - 1,
  judgeModel: "judge-model",
  judgePromptVersion: "judge-prompt",
  judgeReasoningEffort: "high",
  judgeUsage: usage(run, run / 10),
});

describe("summarizeGradedRuns", () => {
  it("uses higher failure counts as worst and aggregates judge usage", () => {
    const summary = summarizeGradedRuns([judgedRun(1, 0.9, 0), judgedRun(2, 0.8, 2)]);

    expect(summary?.worst).toMatchObject({
      decisionAccuracy: 0.8,
      judgeFailures: 2,
      missingResults: 1,
    });
    expect(summary?.judgeUsage).toMatchObject({
      calls: 3,
      inputTokens: 300,
      outputTokens: 60,
      totalTokens: 360,
      reasoningTokens: 0,
      cachedInputTokens: 0,
    });
    expect(summary?.judgeUsage.costUsd).toBeCloseTo(0.3);
  });
});
