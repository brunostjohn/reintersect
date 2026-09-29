import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { evaluateDecisionExtractionFixtureRuns } from "#evals/decisions/runs/multiRun";

const RunStubs = Layer.mergeAll(
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const mocks = vi.hoisted(() => ({
  executeExtraction: vi.fn(),
  summarizeExtraction: vi.fn(),
  decisionEvalGoldGraphs: vi.fn(),
  classifyJudgeFixtures: vi.fn(),
  executeJudgeCandidates: vi.fn(),
  makeEvalModelCallBudget: vi.fn(),
}));

vi.mock("#evals/decisions/extraction/corpus", () => ({
  executeDecisionExtractionFixtures: mocks.executeExtraction,
  summarizeDecisionExtractionResults: mocks.summarizeExtraction,
}));

vi.mock("#evals/decisions/extraction/fixtureBundles", () => ({
  decisionEvalGoldGraphs: mocks.decisionEvalGoldGraphs,
  readDecisionEvalFixtures: vi.fn(),
}));

vi.mock("#evals/decisions/graph/judgeClassification", () => ({
  classifyJudgeFixtures: mocks.classifyJudgeFixtures,
}));

vi.mock("#evals/decisions/graph/judgeCorpus", () => ({
  executeJudgeCandidates: mocks.executeJudgeCandidates,
}));

vi.mock("#evals/decisions/runs/modelCallBudget", () => ({
  makeEvalModelCallBudget: mocks.makeEvalModelCallBudget,
}));

const usage = {
  calls: 1,
  costUsd: 0,
  inputTokens: 2,
  outputTokens: 3,
  totalTokens: 5,
  reasoningTokens: 0,
  cachedInputTokens: 0,
};

describe("decision extraction fixture runs", () => {
  it.scoped("retains every extraction and case judge result outside compact summaries", () =>
    Effect.gen(function* () {
      const invalid = {
        fixture: "fixture-one",
        elapsedMs: 1,
        status: "invalid" as const,
        model: "test/extraction",
        promptVersion: "test-extraction",
        reasoningEffort: "high",
        usage,
        initialWire: "invalid initial output",
        initialError: "initial validation failed",
        repair: { wire: "invalid repair output", error: "repair validation failed" },
        evaluation: {
          passed: 0,
          total: 1,
          score: 0,
          criticalPassed: 0,
          criticalTotal: 0,
          fixturePassed: false,
        },
      };
      const repaired = {
        fixture: "fixture-one",
        elapsedMs: 2,
        status: "completed" as const,
        model: "test/extraction",
        promptVersion: "test-extraction",
        reasoningEffort: "high",
        usage,
        initialWire: "invalid initial output",
        repair: { wire: "repaired output", validationError: "missing decision" },
        extraction: { outcome: "decided" },
        evaluation: {
          passed: 1,
          total: 1,
          score: 1,
          criticalPassed: 0,
          criticalTotal: 0,
          fixturePassed: true,
        },
      };
      const judgeResults = [
        {
          fixture: "fixture-one",
          status: "scored",
          judgeModel: "test/judge",
          judgePromptVersion: "test-judge",
          judgeReasoningEffort: "medium",
          judgeAttempts: 1,
          judgeUnaccountedUsageCalls: 0,
          judgeUsage: usage,
          matches: { goals: [{ goldKey: "goal-1", predictedId: "goal-a" }] },
          score: { decisionEquivalent: true },
        },
        {
          fixture: "fixture-two",
          status: "judgeFailed",
          error: "judge response was invalid",
          judgeAttempts: 2,
          judgeUnaccountedUsageCalls: 0,
          judgeUsage: usage,
        },
      ] as const;

      mocks.makeEvalModelCallBudget.mockReturnValue(
        Effect.succeed({ concurrency: 1, withPermit: (effect: unknown) => effect }),
      );
      mocks.decisionEvalGoldGraphs.mockReturnValue({});
      mocks.classifyJudgeFixtures.mockReturnValue({
        expectedFixtures: [],
        candidates: [],
        unscored: [],
      });
      mocks.executeExtraction.mockImplementation(({ progressScope }: { progressScope: string }) =>
        Effect.succeed(progressScope === "run 1 extract" ? [invalid] : [repaired]),
      );
      mocks.summarizeExtraction.mockImplementation(
        (results: ReadonlyArray<{ status: string }>) => ({
          extractionPromptVersion: "test-extraction",
          extractionModel: "test/extraction",
          extractionReasoningEffort: "high",
          fixtures: results.length,
          completed: 1,
          invalid: 0,
          failed: 0,
          assertionsPassed: 1,
          assertionsTotal: 1,
          score: 1,
          criticalAssertionsPassed: 0,
          criticalAssertionsTotal: 0,
          criticalScore: 0,
          fixturesPassed: 1,
          macroScore: 1,
          elapsedMs: 1,
          usage,
        }),
      );
      mocks.executeJudgeCandidates.mockReturnValue(
        Effect.succeed({
          results: judgeResults,
          unscored: [{ fixture: "fixture-three", reason: "invalidOutput" }],
          summary: {
            judgeModel: "test/judge",
            judgePromptVersion: "test-judge",
            judgeReasoningEffort: "medium",
            judgeUsage: usage,
            judgeFailures: 1,
            decisionAccuracy: 1,
          },
        }),
      );

      const result = yield* evaluateDecisionExtractionFixtureRuns({
        fixtures: [],
        runs: 2,
        graded: true,
      });

      expect(result.extractionRuns).toEqual([
        { run: 1, summary: expect.anything(), results: [invalid] },
        { run: 2, summary: expect.anything(), results: [repaired] },
      ]);
      expect(result.results).toEqual([repaired]);
      expect(result.judgeRuns[0]).toMatchObject({
        run: 1,
        status: "completed",
        result: {
          results: judgeResults,
          failedJudgeFixtures: [{ fixture: "fixture-two", error: "judge response was invalid" }],
        },
      });
      expect(result.summary.graph?.perRun[0]).not.toHaveProperty("results");
      expect(result.summary.graph?.perRun[0]).not.toHaveProperty("failedJudgeFixtures");
      expect(result.summary.graph?.perRun[0]).not.toHaveProperty("unscoredFixtures");
    }).pipe(Effect.provide(RunStubs)),
  );
});
