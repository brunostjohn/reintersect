import type { DecidedDecisionExtraction } from "@reintersect/decisions";
import type { GoldDecisionGraph, GraphMatchResponse } from "#evals/decisions/graph/gold";
import { describe, expect, it } from "vitest";
import { graphMatchIssues } from "#evals/decisions/graph/judge";

const gold = {
  decision: {
    statement: "Use the west bay",
    sourceMessageIds: ["message-1"],
    contributorMemberIds: [],
    evidenceKeys: ["evidence-1", "evidence-2"],
    goalKeys: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      key: "evidence-1",
      statement: "The west bay handles 18 pallets per hour",
      sourceMessageIds: ["message-1"],
      contributorMemberIds: [],
      kind: "metric",
    },
    {
      key: "evidence-2",
      statement: "The morning load is 15 pallets",
      sourceMessageIds: ["message-1"],
      contributorMemberIds: [],
      kind: "metric",
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies GoldDecisionGraph;

const predicted = {
  schemaVersion: "1",
  outcome: "decided",
  members: [{ memberId: "member-1", displayName: "Mara" }],
  decision: {
    id: "decision",
    statement: "Use the west bay",
    sources: [{ messageId: "message-1", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: ["operations"],
    evidenceIds: ["predicted-evidence"],
    goalIds: [],
  },
  goals: [],
  entities: [],
  evidence: [
    {
      id: "predicted-evidence",
      statement: "The west bay handles 18 pallets per hour against a 15-pallet load",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [],
      kind: "metric",
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

const matches = {
  decisionEquivalent: true,
  goals: [],
  entities: [],
  evidence: [
    { goldKey: "evidence-1", predictedId: "predicted-evidence" },
    { goldKey: "evidence-2", predictedId: "predicted-evidence" },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
} satisfies GraphMatchResponse;

describe("graphMatchIssues", () => {
  it("accepts one predicted node covering several gold concepts", () => {
    expect(graphMatchIssues({ gold, predicted, matches })).toEqual([]);
  });

  it("rejects keys and ids placed in the wrong node-type collection", () => {
    expect(
      graphMatchIssues({
        gold,
        predicted,
        matches: {
          ...matches,
          evidence: [],
          goals: [{ goldKey: "evidence-1", predictedId: "predicted-evidence" }],
        },
      }),
    ).toEqual([
      'goals: unknown gold key "evidence-1"',
      'goals: unknown predicted id "predicted-evidence"',
    ]);
  });

  it("rejects exact duplicate match pairs", () => {
    expect(
      graphMatchIssues({
        gold,
        predicted,
        matches: {
          ...matches,
          evidence: [
            { goldKey: "evidence-1", predictedId: "predicted-evidence" },
            { goldKey: "evidence-1", predictedId: "predicted-evidence" },
          ],
        },
      }),
    ).toEqual(['evidence: duplicate match "evidence-1" -> "predicted-evidence"']);
  });
});
