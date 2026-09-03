import type { DecisionModelUsage } from "#decisions/modelUsage";
import { describe, expect, it } from "vitest";
import {
  type JudgedRun,
  summarizeCompositionCorpusRuns,
  summarizeGradedRuns,
} from "#evals/decisions/runs/multiRunSummary";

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

describe("summarizeCompositionCorpusRuns", () => {
  it("retains the latest repair artifacts and counts repair attempts", () => {
    const modelUsage = usage(2, 0.02);
    const initialWire = {
      title: "Initial record",
      summary: [{ type: "text" as const, text: "Unknown evidence.", refs: ["missing"] }],
      context: [],
    };
    const repairWire = {
      title: "Repair record",
      summary: [{ type: "text" as const, text: "Still unknown.", refs: ["missing"] }],
      context: [],
    };
    const result = {
      fixture: "03-notification-defaults.json",
      elapsedMs: 100,
      status: "invalid" as const,
      model: "test-model",
      promptVersion: "test-prompt",
      reasoningEffort: "medium" as const,
      usage: modelUsage,
      initialWire,
      initialError: "summary[0].refs[0]: Unknown reference",
      repair: {
        wire: repairWire,
        error: "summary[0].refs[0]: Unknown reference",
      },
    };
    const summary = summarizeCompositionCorpusRuns(1, [
      {
        run: 1,
        summary: {
          rulerVersion: "test-ruler",
          fixtures: 1,
          completed: 0,
          repaired: 0,
          invalid: 1,
          failed: 0,
          criticalFailures: 0,
          minorFailures: 0,
          proseFailures: 0,
          diagnostics: {
            plainMemberNameInText: 0,
            provenance: {
              memberSegments: 0,
              danglingMemberSegments: 0,
              sentencesWithMultipleMemberSegments: 0,
              longestCitedTextSegmentCharacters: 0,
              maxReferencesPerSegment: 0,
              maxSourceMessagesPerProvenanceMark: 0,
              multiReferenceSegments: 0,
            },
            quantitative: { claims: 0, supported: 0, contradicted: 0, inconclusive: 0 },
          },
          criticalFreeFixtures: 0,
          assertionsPassed: 0,
          assertionsTotal: 0,
          score: 0,
          macroScore: 0,
          model: null,
          reasoningEffort: null,
          promptVersion: null,
          usage: modelUsage,
          elapsedMs: 100,
        },
        results: [result],
      },
    ]);

    expect(summary.summary).toMatchObject({ repairAttempts: 1, repairRate: 1 });
    expect(summary.fixtures).toEqual([
      expect.objectContaining({
        fixture: "03-notification-defaults.json",
        repairAttempts: 1,
      }),
    ]);
    expect(summary.results).toEqual([result]);
  });
});
