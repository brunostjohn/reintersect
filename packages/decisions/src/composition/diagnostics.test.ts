import type { DecidedDecisionExtraction, DecisionCompositionModelOutput } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { prepareDecisionComposition } from "./context";
import { analyzeDecisionCompositionProvenance, countMissingRequiredNodes } from "./diagnostics";

const extraction = {
  schemaVersion: "1",
  outcome: "decided",
  members: [],
  decision: {
    id: "decision-record",
    statement: "Route deliveries through the west bay",
    sources: [{ messageId: "message-1", quote: null }],
    contributors: [],
    category: "process",
    impactDomains: [],
    evidenceIds: ["evidence-record"],
    goalIds: ["goal-record"],
  },
  goals: [
    {
      id: "goal-record",
      statement: "Keep deliveries moving",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [],
      successCriteria: null,
      successCriteriaSources: null,
    },
  ],
  entities: [],
  evidence: [
    {
      id: "evidence-record",
      kind: "observation",
      statement: "The west bay is clear",
      sources: [{ messageId: "message-2", quote: null }],
      contributors: [],
    },
  ],
  options: [],
  actionItems: [],
  reviewTriggers: [],
  unresolvedQuestions: [],
  relatedMembers: [],
} satisfies DecidedDecisionExtraction;

describe("countMissingRequiredNodes", () => {
  it("counts uncited required handles", () => {
    const prepared = prepareDecisionComposition(extraction);
    const composition = {
      title: "Route deliveries through the west bay",
      summary: [
        {
          type: "text",
          text: "The route supports the delivery goal.",
          refs: ["d", "g1", "unknown"],
        },
      ],
      context: [],
    } satisfies DecisionCompositionModelOutput;

    expect(
      countMissingRequiredNodes({
        composition,
        requiredNodes: prepared.projection.requiredNodes,
      }),
    ).toBe(1);
  });
});

describe("analyzeDecisionCompositionProvenance", () => {
  it("counts supplementary goal sources without double-counting the same message", () => {
    const prepared = prepareDecisionComposition({
      ...extraction,
      goals: [
        {
          ...extraction.goals[0],
          successCriteria: "Keep delivery latency below ten minutes.",
          successCriteriaSources: [
            { messageId: "message-1", quote: null },
            { messageId: "message-3", quote: null },
            { referenceId: "github:pull_request:1", partId: "body", quote: "ten minutes" },
          ],
        },
      ],
    });
    const composition = {
      title: "Route deliveries through the west bay",
      summary: [
        {
          type: "text" as const,
          text: "Keep latency below ten minutes.",
          evidence: [{ type: "goal" as const, id: "goal-record" }],
        },
      ],
      context: [],
    };

    expect(
      analyzeDecisionCompositionProvenance({ composition, graph: prepared.graph })
        .maxSourceMessagesPerProvenanceMark,
    ).toBe(2);
  });

  it("measures attribution and citation density without scoring it", () => {
    const prepared = prepareDecisionComposition(extraction);
    const text = "The west bay is clear and supports the chosen route.";
    const composition = {
      title: "Route deliveries through the west bay",
      summary: [
        { type: "member" as const, memberId: "member-record" },
        {
          type: "text" as const,
          text,
          evidence: [
            { type: "decision" as const, id: "decision-record" },
            { type: "evidence" as const, id: "evidence-record" },
          ],
        },
      ],
      context: [
        {
          title: "Delivery goal",
          content: [
            {
              type: "text" as const,
              text: "Keep deliveries moving.",
              evidence: [{ type: "goal" as const, id: "goal-record" }],
            },
          ],
        },
      ],
    };

    expect(analyzeDecisionCompositionProvenance({ composition, graph: prepared.graph })).toEqual({
      memberSegments: 1,
      danglingMemberSegments: 1,
      sentencesWithMultipleMemberSegments: 0,
      longestCitedTextSegmentCharacters: text.length,
      maxReferencesPerSegment: 2,
      maxSourceMessagesPerProvenanceMark: 2,
      multiReferenceSegments: 1,
    });
  });

  it("counts a member segment as flowing when its text continues the sentence", () => {
    const prepared = prepareDecisionComposition(extraction);
    const composition = {
      title: "Route deliveries through the west bay",
      summary: [
        { type: "member" as const, memberId: "member-1" },
        {
          type: "text" as const,
          text: " reported that the west bay is clear.",
          evidence: [{ type: "decision" as const, id: "decision-record" }],
        },
      ],
      context: [],
    };

    expect(
      analyzeDecisionCompositionProvenance({ composition, graph: prepared.graph })
        .danglingMemberSegments,
    ).toBe(0);
  });

  it("counts sentences containing multiple member segments without scoring them", () => {
    const prepared = prepareDecisionComposition(extraction);
    const composition = {
      title: "Route deliveries through the west bay",
      summary: [
        { type: "member" as const, memberId: "member-1" },
        { type: "text" as const, text: " raised the capacity constraint, and ", evidence: [] },
        { type: "member" as const, memberId: "member-2" },
        {
          type: "text" as const,
          text: " clarified the route around it.",
          evidence: [{ type: "decision" as const, id: "decision-record" }],
        },
      ],
      context: [],
    };

    expect(
      analyzeDecisionCompositionProvenance({ composition, graph: prepared.graph })
        .sentencesWithMultipleMemberSegments,
    ).toBe(1);
  });
});
