import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { recordDecisionBaseline } from "#evals/decisions/artifacts/baselineRecord";

const codeRevision = "a".repeat(40);
const currentCorpus = {
  hash: "b".repeat(64),
  fixtureNames: ["01-fixture.json", "02-fixture.json"],
};
const usage = {
  calls: 1,
  costUsd: 0.1,
  inputTokens: 100,
  outputTokens: 50,
  totalTokens: 150,
  reasoningTokens: 0,
  cachedInputTokens: 0,
};

const artifact = {
  mode: "fresh",
  profile: "baseline",
  selectedFixtureNames: ["01-fixture.json", "02-fixture.json"],
  corpusHash: currentCorpus.hash,
  concurrency: 8,
  metricVersion: "metric-1",
  extractionSchemaVersion: "1",
  retryPolicyVersion: "retry-1",
  runCount: 3,
  graphGrading: true,
  extractionPromptVersion: "2026-08-18.1",
  extractionModel: "test-extraction-model",
  extractionReasoningEffort: "medium",
  judgePromptVersion: "judge-1",
  judgeModel: "test-judge-model",
  judgeReasoningEffort: "none",
  summary: {
    runs: 3,
    fixtures: 2,
    extractionPromptVersion: "2026-08-18.1",
    extractionModel: "test-extraction-model",
    extractionReasoningEffort: "medium",
    graph: {
      judgedRuns: 3,
      judgeModel: "test-judge-model",
      judgePromptVersion: "judge-1",
      judgeReasoningEffort: "none",
      integrity: null,
      mean: { decisionAccuracy: 0.5, judgedDecisionAccuracy: 1 },
      worst: { decisionAccuracy: 0.5, judgedDecisionAccuracy: 1 },
      spread: { decisionAccuracy: 0, judgedDecisionAccuracy: 0 },
      perRun: [
        {
          run: 1,
          judgeFailures: 0,
          missingResults: 0,
          extractionFailures: 0,
          invalidOutputs: 0,
          falseInsufficients: 0,
          judgeAttempts: 1,
          judgeUnaccountedUsageCalls: 0,
          judgeUsage: usage,
        },
        {
          run: 2,
          judgeFailures: 0,
          missingResults: 0,
          extractionFailures: 1,
          invalidOutputs: 0,
          falseInsufficients: 0,
          judgeAttempts: 1,
          judgeUnaccountedUsageCalls: 0,
          judgeUsage: usage,
        },
        {
          run: 3,
          judgeFailures: 0,
          missingResults: 0,
          extractionFailures: 0,
          invalidOutputs: 2,
          falseInsufficients: 0,
          judgeAttempts: 1,
          judgeUnaccountedUsageCalls: 0,
          judgeUsage: usage,
        },
      ],
    },
    meanScore: 0.97,
    worstRunScore: 0.96,
    meanCriticalScore: 1,
    worstRunCriticalScore: 1,
    fixturesAlwaysPassed: 2,
    repairAttempts: 0,
    repairRate: 0,
    invalid: 0,
    failed: 0,
    judgeRunFailures: 0,
    meanElapsedMs: 1000,
    usage: {
      calls: 6,
      costUsd: 0.5,
      inputTokens: 100,
      outputTokens: 100,
      totalTokens: 200,
      reasoningTokens: null,
      cachedInputTokens: 0,
    },
  },
  fixtures: [
    {
      fixture: "01-fixture.json",
      runs: 3,
      passes: 3,
      alwaysPassed: true,
      meanScore: 1,
      worstScore: 1,
      repairAttempts: 0,
      invalid: 0,
      failed: 0,
      failedAssertionLabels: [],
    },
    {
      fixture: "02-fixture.json",
      runs: 3,
      passes: 3,
      alwaysPassed: true,
      meanScore: 1,
      worstScore: 1,
      repairAttempts: 0,
      invalid: 0,
      failed: 0,
      failedAssertionLabels: [],
    },
  ],
  results: [{ fixture: "01-fixture.json", status: "completed", extraction: { huge: "payload" } }],
  judgeRuns: [{ run: 1, status: "completed" }],
};

describe("recordDecisionBaseline", () => {
  it.scoped("projects a baseline artifact into a compact committed record", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(`${root}/v1-baseline.json`, JSON.stringify(artifact));

      const record = yield* recordDecisionBaseline({
        artifactPath: `${root}/v1-baseline.json`,
        codeRevision,
        currentCorpus,
      });

      expect(record.sourceArtifact).toBe("v1-baseline.json");
      expect(record.identity.extraction.promptVersion).toBe("2026-08-18.1");
      expect(record.identity.codeRevision).toBe(codeRevision);
      expect(record.identity.corpusHash).toBe(currentCorpus.hash);
      expect(record.identity.metricVersion).toBe("metric-1");
      expect(record.runCount).toBe(3);
      expect(record.summary.graph?.mean.decisionAccuracy).toBe(0.5);
      expect(record.summary.graph).not.toHaveProperty("perRun");
      expect(record.summary.graph?.worst).toMatchObject({
        extractionFailures: 1,
        invalidOutputs: 2,
      });
      expect(record.summary).not.toHaveProperty("usage");
      expect(record.usage.judge.calls).toBe(3);
      expect(record.usage.knownTotal.calls).toBe(9);
      expect(record.usage.judgeUsageCompleteness).toBe("complete");
      expect(record).not.toHaveProperty("results");
      expect(record.fixtures[0]?.fixture).toBe("01-fixture.json");
      expect(Date.parse(record.recordedAt)).not.toBeNaN();
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects non-baseline profiles and ungraded artifacts", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(
        `${root}/candidate.json`,
        JSON.stringify({ ...artifact, profile: "candidate" }),
      );
      yield* fileSystem.writeFileString(
        `${root}/ungraded.json`,
        JSON.stringify({ ...artifact, graphGrading: false }),
      );

      const candidate = yield* Effect.exit(
        recordDecisionBaseline({
          artifactPath: `${root}/candidate.json`,
          codeRevision,
          currentCorpus,
        }),
      );
      const ungraded = yield* Effect.exit(
        recordDecisionBaseline({
          artifactPath: `${root}/ungraded.json`,
          codeRevision,
          currentCorpus,
        }),
      );

      expect(Exit.isFailure(candidate)).toBe(true);
      expect(Exit.isFailure(ungraded)).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects partial and internally inconsistent baseline artifacts", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const root = yield* fileSystem.makeTempDirectoryScoped();
      yield* fileSystem.writeFileString(
        `${root}/partial.json`,
        JSON.stringify({
          ...artifact,
          fixtures: artifact.fixtures.slice(0, 1),
          summary: {
            ...artifact.summary,
            extractionModel: "different-model",
          },
        }),
      );

      const result = yield* Effect.exit(
        recordDecisionBaseline({
          artifactPath: `${root}/partial.json`,
          codeRevision,
          currentCorpus,
        }),
      );

      expect(Exit.isFailure(result)).toBe(true);
      if (Exit.isFailure(result)) {
        expect(result.cause).toMatchObject({
          _tag: "Fail",
          error: {
            _tag: "DecisionBaselineRecordError",
            message: expect.stringContaining("fixture summaries do not exactly match"),
          },
        });
      }
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
