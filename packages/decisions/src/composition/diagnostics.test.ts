import type { DecidedDecisionExtraction, DecisionCompositionModelOutput } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { prepareDecisionComposition } from "./context";
import { countMissingRequiredNodes } from "./diagnostics";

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
      sources: [{ messageId: "message-1", quote: null }],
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
