import type { DecidedDecisionExtraction } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Option, Schema } from "effect";
import { prepareDecisionComposition } from "./context";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { DecisionRefKeySchema } from "./types";

const extraction = (overrides: Partial<DecidedDecisionExtraction> = {}) =>
  ({
    schemaVersion: "1",
    outcome: "decided",
    members: [{ memberId: "member-1", displayName: "Mara" }],
    decision: {
      id: "post-42",
      statement: "Route deliveries through the west bay",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [{ memberId: "member-1", kind: "proposed" }],
      category: "process",
      impactDomains: [],
      evidenceIds: ["plain-id"],
      goalIds: ["plain-id"],
    },
    goals: [
      {
        id: "plain-id",
        statement: "Ship the first route",
        sources: [{ messageId: "message-1", quote: null }],
        contributors: [],
        successCriteria: null,
        successCriteriaSources: null,
      },
    ],
    entities: [],
    evidence: [
      {
        id: "plain-id",
        kind: "observation",
        statement: "The west bay is available",
        sources: [{ messageId: "message-1", quote: null }],
        contributors: [],
      },
    ],
    options: [],
    actionItems: [],
    reviewTriggers: [],
    unresolvedQuestions: [],
    relatedMembers: [],
    ...overrides,
  }) as DecidedDecisionExtraction;

describe("prepareDecisionComposition", () => {
  it("indexes plain IDs independently for each evidence type", () => {
    const prepared = prepareDecisionComposition(extraction());
    const goalKey = decisionEvidenceRefKey({ type: "goal", id: "plain-id" });
    const evidenceKey = decisionEvidenceRefKey({ type: "evidence", id: "plain-id" });

    expect(goalKey).not.toBe(evidenceKey);
    expect(Schema.is(DecisionRefKeySchema)(goalKey)).toBe(true);
    expect(Schema.is(DecisionRefKeySchema)("plain-id")).toBe(false);
    expect(Option.isSome(prepared.graph.nodes.get(goalKey))).toBe(true);
    expect(Option.isSome(prepared.graph.nodes.get(evidenceKey))).toBe(true);
    expect(prepared.projection.coreEvidence.goals.map((goal) => goal.id)).toEqual(["g1"]);
    expect(prepared.projection.coreEvidence.evidence.map((evidence) => evidence.id)).toEqual([
      "e1",
    ]);
    expect(prepared.handles.resolve("goal", "g1")).toEqual(
      Option.some({ persistentId: "plain-id" }),
    );
    expect(prepared.handles.resolve("evidence", "e1")).toEqual(
      Option.some({ persistentId: "plain-id" }),
    );
  });
});
