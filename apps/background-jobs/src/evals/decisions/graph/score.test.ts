import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph, GraphMatchResponse } from "#evals/decisions/graph/gold";
import { describe, expect, it } from "vitest";
import { scoreDecisionGraph } from "#evals/decisions/graph/score";

const gold: GoldDecisionGraph = {
  decision: {
    statement: "Route morning deliveries through the west bay",
    sourceMessageIds: ["m4"],
    contributorMemberIds: ["member-1"],
    evidenceKeys: ["c1"],
    goalKeys: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      key: "c1",
      kind: "metric",
      statement: "West bay handles 18 pallets per hour",
      sourceMessageIds: ["m2", "m3"],
      contributorMemberIds: ["member-1"],
    },
    {
      key: "c2",
      kind: null,
      statement: "Morning load is 15 pallets",
      sourceMessageIds: ["m2"],
      contributorMemberIds: [],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const predicted = {
  schemaVersion: "1",
  outcome: "decided",
  members: [
    { memberId: "member-1", displayName: "Mara" },
    { memberId: "member-2", displayName: "Devin" },
  ],
  decision: {
    statement: "Send morning deliveries to the west bay",
    sources: [{ messageId: "m4", quote: null }],
    contributors: [{ memberId: "member-1", kind: "proposed" }],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: ["evidence-1", "evidence-9"],
    goalIds: [],
    id: "decision",
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "evidence-1",
      kind: "metric",
      statement: "The west bay moves 18 pallets per hour",
      sources: [{ messageId: "m2", quote: null }],
      contributors: [
        { memberId: "member-1", kind: "reported" },
        { memberId: "member-2", kind: "clarified" },
      ],
    },
    {
      id: "evidence-9",
      kind: "observation",
      statement: "The east dock is closed for repairs",
      sources: [{ messageId: "m5", quote: null }],
      contributors: [],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const matches: GraphMatchResponse = {
  decisionEquivalent: true,
  goals: [],
  entities: [],
  evidence: [
    { goldKey: "c1", predictedId: "evidence-1" },
    { goldKey: "missing", predictedId: "evidence-9" },
    { goldKey: "c1", predictedId: "unknown-prediction" },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
};

const splitMatches: GraphMatchResponse = {
  ...matches,
  evidence: [
    { goldKey: "c1", predictedId: "evidence-1" },
    { goldKey: "c1", predictedId: "evidence-9" },
  ],
};

const mergedPredicted = {
  ...predicted,
  decision: { ...predicted.decision, evidenceIds: ["evidence-1"] },
  evidence: [
    {
      ...predicted.evidence[0],
      statement: "The west bay moves 18 pallets per hour against a 15-pallet morning load",
    },
  ],
} satisfies DecidedDecisionExtraction;

const mergedMatches: GraphMatchResponse = {
  ...matches,
  evidence: [
    { goldKey: "c1", predictedId: "evidence-1" },
    { goldKey: "c2", predictedId: "evidence-1" },
  ],
};

const entityGold: GoldDecisionGraph = {
  ...gold,
  entities: [
    { key: "west-bay", name: "west bay", kind: "system", sourceMessageIds: ["m2"] },
    { key: "haulers", name: "Prairie Haulers", kind: null, sourceMessageIds: ["m3"] },
  ],
};

const entityPredicted = {
  ...predicted,
  entities: [
    {
      id: "entity-1",
      name: "the west bay",
      kind: "team",
      sources: [{ messageId: "m2", quote: null }],
    },
    {
      id: "entity-2",
      name: "Prairie Haulers",
      kind: "customer",
      sources: [{ messageId: "m3", quote: null }],
    },
    {
      id: "entity-3",
      name: "the east dock",
      kind: "system",
      sources: [{ messageId: "m5", quote: null }],
    },
  ],
} satisfies DecidedDecisionExtraction;

const entityMatches: GraphMatchResponse = {
  ...matches,
  entities: [
    { goldKey: "west-bay", predictedId: "entity-1" },
    { goldKey: "haulers", predictedId: "entity-2" },
  ],
};

describe("scoreDecisionGraph", () => {
  it("credits exact resource parts and distinguishes message and resource identities", () => {
    const source = { referenceId: "web:https://example.com/guide", partId: "body:v2" };
    const resourceGold = {
      ...gold,
      decision: { ...gold.decision, sourceMessageIds: [], resourceSources: [source] },
      evidence: [],
    };
    const resourcePredicted = {
      ...predicted,
      evidence: [],
      decision: {
        ...predicted.decision,
        sources: [{ ...source, quote: "source quote" }],
      },
    };
    const resourceMatches = { ...matches, evidence: [] };
    const scoreSources = (value: DecidedDecisionExtraction) =>
      scoreDecisionGraph({
        gold: resourceGold,
        predicted: value,
        matches: resourceMatches,
      });

    expect(scoreSources(resourcePredicted).sourceF1Mean).toBe(1);

    for (const wrong of [
      { ...source, partId: "summary", quote: "source quote" },
      { ...source, referenceId: "web:https://example.com/other", quote: "source quote" },
      { messageId: `resource:${JSON.stringify([source.referenceId, source.partId])}`, quote: null },
    ]) {
      const scored = scoreSources({
        ...resourcePredicted,
        decision: { ...resourcePredicted.decision, sources: [wrong] },
      });

      expect(scored.sourceF1Mean).toBe(0);
      expect(scored.integrity.informational).toMatchObject({ addedSources: 1, missedSources: 1 });
    }

    const collision = scoreDecisionGraph({
      gold: {
        ...resourceGold,
        decision: {
          ...resourceGold.decision,
          resourceSources: [{ referenceId: "a:b", partId: "c" }],
        },
      },
      predicted: {
        ...resourcePredicted,
        decision: {
          ...resourcePredicted.decision,
          sources: [{ referenceId: "a", partId: "b:c", quote: "source quote" }],
        },
      },
      matches: resourceMatches,
    });

    expect(collision.sourceF1Mean).toBe(0);
  });

  const score = scoreDecisionGraph({ gold, predicted, matches });

  it("drops matches naming a gold key or prediction that does not exist", () => {
    expect(score.nodes.evidence).toMatchObject({
      gold: 2,
      predicted: 2,
      matched: 1,
      coveredGold: 1,
    });
    expect(score.nodes.evidence.precision).toBeCloseTo(0.5);
    expect(score.nodes.evidence.recall).toBeCloseTo(0.5);
    expect(score.nodeMicro.f1).toBeCloseTo(0.5);
  });

  it("credits several predicted atoms that split one fused gold statement", () => {
    const split = scoreDecisionGraph({ gold, predicted, matches: splitMatches });

    expect(split.nodes.evidence).toMatchObject({ predicted: 2, matched: 2, coveredGold: 1 });
    expect(split.nodes.evidence.precision).toBeCloseTo(1);
    expect(split.nodes.evidence.recall).toBeCloseTo(0.5);
  });

  it("credits one predicted node that covers several gold concepts without duplicating precision", () => {
    const merged = scoreDecisionGraph({
      gold: { ...gold, decision: { ...gold.decision, evidenceKeys: ["c1", "c2"] } },
      predicted: mergedPredicted,
      matches: mergedMatches,
    });

    expect(merged.nodes.evidence).toMatchObject({
      gold: 2,
      predicted: 1,
      matched: 1,
      coveredGold: 2,
    });
    expect(merged.nodes.evidence.precision).toBe(1);
    expect(merged.nodes.evidence.recall).toBe(1);
    expect(merged.edges.decisionEvidence).toMatchObject({
      gold: 2,
      predicted: 1,
      matched: 1,
      coveredGold: 2,
    });
    expect(merged.edges.decisionEvidence.precision).toBe(1);
    expect(merged.edges.decisionEvidence.recall).toBe(1);
  });

  it("maps decision evidence edges through evidence matches", () => {
    expect(score.edges.decisionEvidence).toMatchObject({ gold: 1, predicted: 2, matched: 1 });
    expect(score.edges.decisionEvidence.precision).toBeCloseTo(0.5);
    expect(score.edges.decisionEvidence.recall).toBeCloseTo(1);
  });

  it("scores sources over matched pairs including the decision", () => {
    expect(score.decisionEquivalent).toBe(true);
    expect(score.sourceF1Mean).toBeCloseTo((1 + 2 / 3) / 2);
  });

  it("scores contributors as a set over every pair naming at least one member", () => {
    expect(score.contributors.pairs).toBe(2);
    expect(score.contributors.recall).toBeCloseTo(1);
    expect(score.contributors.precision).toBeCloseTo((1 + 1 / 2) / 2);
    expect(score.contributors.f1).toBeCloseTo((1 + 2 / 3) / 2);
  });

  it("scores evidence kinds only over matched pairs whose gold node states a kind", () => {
    const split = scoreDecisionGraph({ gold, predicted, matches: splitMatches });

    expect(score.kindAccuracy).toMatchObject({ correct: 1, total: 1, accuracy: 1 });
    expect(split.kindAccuracy).toMatchObject({ correct: 1, total: 2 });
    expect(split.kindAccuracy.accuracy).toBeCloseTo(0.5);
  });

  it("scores entities as nodes and their kinds only where gold states one", () => {
    const entityScore = scoreDecisionGraph({
      gold: entityGold,
      predicted: entityPredicted,
      matches: entityMatches,
    });

    expect(entityScore.nodes.entities).toMatchObject({
      gold: 2,
      predicted: 3,
      matched: 2,
      coveredGold: 2,
    });
    expect(entityScore.nodes.entities.recall).toBeCloseTo(1);
    expect(entityScore.nodes.entities.precision).toBeCloseTo(2 / 3);
    expect(entityScore.entityKindAccuracy).toMatchObject({ correct: 0, total: 1, accuracy: 0 });
    expect(score.entityKindAccuracy).toMatchObject({ correct: 0, total: 0, accuracy: 1 });
  });

  it("treats empty gold collections as perfect", () => {
    expect(score.nodes.goals).toMatchObject({ precision: 1, recall: 1, f1: 1 });
    expect(score.nodes.options).toMatchObject({ precision: 1, recall: 1, f1: 1 });
  });
});
