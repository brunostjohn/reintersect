import type { DecidedDecisionExtraction, DecisionExtraction } from "@reintersect/decisions";
import type { DecisionModelUsage } from "#decisions/modelUsage";
import type { GoldDecisionGraph, GraphMatchResponse } from "#evals/decisions/graph/gold";
import { describe, expect, it } from "vitest";
import {
  classifyJudgeFixtures,
  type ScoredJudgeResult,
  summarizeJudgeResults,
} from "#evals/decisions/graph/judgeClassification";
import { scoreDecisionGraph } from "#evals/decisions/graph/score";

const gold: GoldDecisionGraph = {
  decision: {
    statement: "Route morning deliveries through the west bay",
    sourceMessageIds: ["m4"],
    contributorMemberIds: [],
    evidenceKeys: [],
    goalKeys: [],
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const predicted = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "m1", displayName: "Morgan Lee" }],
  decision: {
    statement: "Send morning deliveries to the west bay",
    sources: [{ messageId: "m4", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: [],
    goalIds: [],
    id: "decision",
  },
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const emptyMatches = (decisionEquivalent: boolean): GraphMatchResponse => ({
  decisionEquivalent,
  goals: [],
  entities: [],
  evidence: [],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
});

const usage: DecisionModelUsage = {
  calls: 1,
  costUsd: null,
  inputTokens: 100,
  outputTokens: 50,
  totalTokens: 150,
  reasoningTokens: null,
  cachedInputTokens: null,
};

const scoredResult = (decisionEquivalent: boolean): ScoredJudgeResult => ({
  status: "scored",
  judgeModel: "judge-model",
  judgePromptVersion: "judge-v1",
  judgeReasoningEffort: "none",
  judgeAttempts: 1,
  judgeUnaccountedUsageCalls: 0,
  judgeUsage: usage,
  score: scoreDecisionGraph({ gold, predicted, matches: emptyMatches(decisionEquivalent) }),
});

const decidedResult = (fixture: string) => ({
  fixture,
  status: "completed" as const,
  extraction: predicted,
});

const insufficientResult = (fixture: string) => ({
  fixture,
  status: "completed" as const,
  extraction: {
    schemaVersion: "1",
    outcome: "insufficient",
    reason: "No decision was made",
  } satisfies DecisionExtraction,
});

describe("classifyJudgeFixtures", () => {
  it("keeps every gold fixture in the protected set and names each unscored reason", () => {
    const classification = classifyJudgeFixtures({
      results: [
        decidedResult("01-decided"),
        insufficientResult("02-false-insufficient"),
        { fixture: "03-invalid", status: "invalid" as const },
        { fixture: "04-failed", status: "failed" as const },
        insufficientResult("06-no-gold"),
      ],
      goldGraphs: {
        "01-decided": gold,
        "02-false-insufficient": gold,
        "03-invalid": gold,
        "04-failed": gold,
        "05-missing": gold,
      },
      expectedFixtureNames: [
        "01-decided",
        "02-false-insufficient",
        "03-invalid",
        "04-failed",
        "05-missing",
        "06-no-gold",
      ],
    });

    expect(classification.expectedFixtures).toEqual([
      "01-decided",
      "02-false-insufficient",
      "03-invalid",
      "04-failed",
      "05-missing",
    ]);
    expect(Array.from(classification.candidates, (candidate) => candidate.fixture)).toEqual([
      "01-decided",
    ]);
    expect(classification.unscored).toEqual([
      { fixture: "02-false-insufficient", reason: "falseInsufficient" },
      { fixture: "03-invalid", reason: "invalidOutput" },
      { fixture: "04-failed", reason: "extractionFailed" },
      { fixture: "05-missing", reason: "missingResult" },
    ]);
  });

  it("derives the protected set from the results when no expected names are given", () => {
    const classification = classifyJudgeFixtures({
      results: [decidedResult("01-decided"), insufficientResult("06-no-gold")],
      goldGraphs: { "01-decided": gold },
    });

    expect(classification.expectedFixtures).toEqual(["01-decided"]);
    expect(classification.unscored).toEqual([]);
  });
});

describe("summarizeJudgeResults", () => {
  it("reports 0.5 end-to-end accuracy for one correct decision and one false insufficient", () => {
    const classification = classifyJudgeFixtures({
      results: [decidedResult("01-decided"), insufficientResult("02-false-insufficient")],
      goldGraphs: { "01-decided": gold, "02-false-insufficient": gold },
    });
    const summary = summarizeJudgeResults(classification, [scoredResult(true)]);

    expect(summary.expectedFixtures).toBe(2);
    expect(summary.decisionAccuracy).toBe(0.5);
    expect(summary.judgedDecisionAccuracy).toBe(1);
    expect(summary.falseInsufficients).toBe(1);
    expect(summary.scoredFixtures).toBe(1);
  });

  it("never lets a judge failure increase an end-to-end metric", () => {
    const classification = classifyJudgeFixtures({
      results: [decidedResult("01-decided"), decidedResult("02-decided")],
      goldGraphs: { "01-decided": gold, "02-decided": gold },
    });
    const fullyScored = summarizeJudgeResults(classification, [
      scoredResult(true),
      scoredResult(false),
    ]);
    const judgeFailed = summarizeJudgeResults(classification, [
      scoredResult(true),
      {
        status: "judgeFailed",
        judgeAttempts: 3,
        judgeUnaccountedUsageCalls: 1,
        judgeUsage: usage,
      },
    ]);

    expect(fullyScored.decisionAccuracy).toBe(0.5);
    expect(judgeFailed.decisionAccuracy).toBe(0.5);
    expect(judgeFailed.judgeFailures).toBe(1);
    expect(judgeFailed.judgeAttempts).toBe(4);
    expect(judgeFailed.judgeUnaccountedUsageCalls).toBe(1);
    expect(judgeFailed.judgeUsage.calls).toBe(2);
    expect(judgeFailed.decisionAccuracy).toBeLessThanOrEqual(fullyScored.decisionAccuracy);
  });

  it("keeps invalid and missing outputs in the denominator and failure counts", () => {
    const classification = classifyJudgeFixtures({
      results: [decidedResult("01-decided"), { fixture: "03-invalid", status: "invalid" as const }],
      goldGraphs: { "01-decided": gold, "03-invalid": gold, "05-missing": gold },
      expectedFixtureNames: ["01-decided", "03-invalid", "05-missing"],
    });
    const summary = summarizeJudgeResults(classification, [scoredResult(true)]);

    expect(summary.expectedFixtures).toBe(3);
    expect(summary.invalidOutputs).toBe(1);
    expect(summary.missingResults).toBe(1);
    expect(summary.decisionAccuracy).toBeCloseTo(1 / 3);
  });
});
