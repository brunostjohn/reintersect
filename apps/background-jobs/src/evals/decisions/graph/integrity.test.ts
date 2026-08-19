import { describe, expect, it } from "vitest";
import { scoreGraphIntegrity, summarizeGraphIntegrity } from "#evals/decisions/graph/integrity";

const nodeTypes = [
  { type: "evidence", gold: 2, predicted: 3, matchedPredicted: 1, coveredGold: 1 },
  { type: "entities", gold: 1, predicted: 5, matchedPredicted: 1, coveredGold: 1 },
];

const pairs = [
  {
    goldContributors: ["member-1"],
    goldSources: ["m2", "m3"],
    predictedContributors: ["member-1", "member-2"],
    predictedSources: ["m2"],
  },
];

describe("scoreGraphIntegrity", () => {
  const score = scoreGraphIntegrity({ decisionEquivalent: true, nodeTypes, pairs });

  it("treats additional predictions as enrichment and missed gold nodes as coverage gaps", () => {
    expect(score.enrichment.additionalNodes).toBe(2);
    expect(score.coverage.missedNodes).toBe(1);
  });

  it("treats additional contributors as enrichment and omissions as coverage gaps", () => {
    expect(score.enrichment.additionalContributors).toBe(1);
    expect(score.coverage.missedContributors).toBe(0);
  });

  it("keeps additional entities informational", () => {
    expect(score.informational.additionalEntities).toBe(4);
    expect(score.critical.total).toBe(0);
  });

  it("reports source differences as informational rather than fabrication", () => {
    expect(score.informational.addedSources).toBe(0);
    expect(score.informational.missedSources).toBe(1);
    expect(score.coverage.total).toBe(1);
  });

  it("counts a non-equivalent decision as one critical failure", () => {
    const wrong = scoreGraphIntegrity({ decisionEquivalent: false, nodeTypes, pairs });

    expect(wrong.critical.wrongDecision).toBe(1);
    expect(wrong.critical.total).toBe(1);
  });
});

describe("summarizeGraphIntegrity", () => {
  it("summarizes decision failures, coverage gaps, and enrichment separately", () => {
    const clean = scoreGraphIntegrity({
      decisionEquivalent: true,
      nodeTypes: [{ type: "evidence", gold: 1, predicted: 1, matchedPredicted: 1, coveredGold: 1 }],
      pairs: [],
    });
    const summary = summarizeGraphIntegrity([
      scoreGraphIntegrity({ decisionEquivalent: true, nodeTypes, pairs }),
      clean,
    ]);

    expect(summary.scoredFixtures).toBe(2);
    expect(summary.fixturesWithoutCriticalFailure).toBe(2);
    expect(summary.criticalFreeRate).toBe(1);
    expect(summary.critical.total).toBe(0);
    expect(summary.coverage.total).toBe(1);
    expect(summary.enrichment.total).toBe(3);
    expect(summary.worstFixtureCriticalCount).toBe(0);
  });
});
