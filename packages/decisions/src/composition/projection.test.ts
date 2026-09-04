import type { DecidedDecisionExtraction } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { prepareDecisionComposition } from "./context";
import { COMPOSITION_BUDGET } from "./projection";
import { CompositionMemberNotRegisteredError } from "./types";

const evidence = (id: string, statement: string) => ({
  id,
  kind: "observation" as const,
  statement,
  sources: [{ messageId: "message-1", quote: null }],
  contributors: [],
});

const goal = (id: string) => ({
  id,
  statement: `goal ${id}`,
  sources: [{ messageId: "message-1", quote: null }],
  contributors: [],
  successCriteria: null,
  successCriteriaSources: null,
});

type DecisionOption = DecidedDecisionExtraction["options"][number];

interface OptionOptions {
  readonly id: string;
  readonly disposition: "chosen" | "rejected";
  readonly reasonEvidenceIds?: readonly string[];
  readonly dispositionReason?: string;
}

const option = ({
  id,
  disposition,
  reasonEvidenceIds = [],
  dispositionReason,
}: OptionOptions): DecisionOption => {
  const base = {
    id,
    statement: `option ${id}`,
    sources: [{ messageId: "message-1", quote: null }],
    contributors: [],
  };

  if (disposition === "chosen") return { ...base, disposition };
  if (dispositionReason === undefined) {
    return {
      ...base,
      disposition,
      reasonEvidenceIds,
      dispositionReason: null,
      dispositionSources: [],
    };
  }

  return {
    ...base,
    disposition,
    reasonEvidenceIds,
    dispositionReason,
    dispositionSources: [{ messageId: "message-1", quote: null }],
  };
};

const extraction = (overrides: Partial<DecidedDecisionExtraction> = {}) =>
  ({
    schemaVersion: "1",
    outcome: "decided",
    members: [{ memberId: "member-1", displayName: "Mara" }],
    decision: {
      id: "decision",
      statement: "Route deliveries through the west bay",
      sources: [{ messageId: "message-1", quote: null }],
      contributors: [],
      category: "process",
      impactDomains: [],
      evidenceIds: ["evidence-1"],
      goalIds: ["goal-1"],
    },
    goals: [goal("goal-1")],
    entities: [],
    evidence: [evidence("evidence-1", "referenced"), evidence("evidence-2", "unreferenced")],
    options: [
      option({ id: "option-1", disposition: "chosen" }),
      option({ id: "option-2", disposition: "rejected", reasonEvidenceIds: ["evidence-2"] }),
    ],
    actionItems: [],
    reviewTriggers: [],
    unresolvedQuestions: [],
    relatedMembers: [],
    ...overrides,
  }) satisfies DecidedDecisionExtraction;

describe("buildCompositionProjection", () => {
  it("routes decision-referenced evidence to coreEvidence and the rest to optionalContext", () => {
    const { projection } = prepareDecisionComposition(extraction());

    expect(projection.coreEvidence.evidence.map((item) => item.id)).toEqual(["e1"]);
    expect(projection.coreEvidence.goals.map((item) => item.id)).toEqual(["g1"]);
    expect(projection.optionalContext).toEqual([]);
    expect(projection.requiredNodes).toEqual(["d", "g1", "e1"]);
  });

  it("keeps only non-chosen options as alternatives and resolves their reason evidence", () => {
    const { projection } = prepareDecisionComposition(extraction());

    expect(projection.alternatives).toHaveLength(1);
    expect(projection.alternatives[0]?.option.id).toBe("o1");
    expect(projection.alternatives[0]?.reasonEvidence.map((item) => item.id)).toEqual(["e2"]);
  });

  it("treats evidence referenced only by an alternative as referenced, not optional", () => {
    const { projection } = prepareDecisionComposition(extraction());

    expect(projection.optionalContext.map((item) => item.id)).not.toContain("e2");
  });

  it("reuses one handle when the same evidence appears in multiple projection roles", () => {
    const { projection } = prepareDecisionComposition(
      extraction({
        options: [
          option({ id: "option-1", disposition: "chosen" }),
          option({ id: "option-2", disposition: "rejected", reasonEvidenceIds: ["evidence-1"] }),
        ],
      }),
    );

    expect(projection.coreEvidence.evidence[0]?.id).toBe("e1");
    expect(projection.alternatives[0]?.reasonEvidence[0]?.id).toBe("e1");
  });

  it("drops unreferenced evidence into optionalContext", () => {
    const { projection } = prepareDecisionComposition(
      extraction({
        options: [option({ id: "option-1", disposition: "chosen" })],
      }),
    );

    expect(projection.optionalContext.map((item) => item.id)).toEqual(["e2"]);
  });

  it("ignores edges pointing at nodes that do not exist", () => {
    const { projection } = prepareDecisionComposition(
      extraction({
        decision: {
          id: "decision",
          statement: "Route deliveries through the west bay",
          sources: [{ messageId: "message-1", quote: null }],
          contributors: [],
          category: "process",
          impactDomains: [],
          evidenceIds: ["evidence-1", "missing"],
          goalIds: ["missing-goal"],
        },
      }),
    );

    expect(projection.coreEvidence.evidence.map((item) => item.id)).toEqual(["e1"]);
    expect(projection.coreEvidence.goals).toEqual([]);
  });

  it("trims optional context first when the projection exceeds the item budget", () => {
    const many = Array.from({ length: 12 }, (_, index) => evidence(`evidence-${index}`, "item"));
    const { projection } = prepareDecisionComposition(
      extraction({
        evidence: many,
        decision: {
          id: "decision",
          statement: "Route deliveries through the west bay",
          sources: [{ messageId: "message-1", quote: null }],
          contributors: [],
          category: "process",
          impactDomains: [],
          evidenceIds: many.slice(0, 8).map((item) => item.id),
          goalIds: ["goal-1"],
        },
        options: [],
      }),
    );

    expect(projection.coreEvidence.evidence).toHaveLength(COMPOSITION_BUDGET.maxCoreEvidence);
    expect(projection.optionalContext.length).toBeLessThanOrEqual(
      COMPOSITION_BUDGET.maxOptionalContext,
    );
  });

  it("never trims the governing decision or its core evidence", () => {
    const many = Array.from({ length: 30 }, (_, index) => evidence(`evidence-${index}`, "item"));
    const { projection } = prepareDecisionComposition(
      extraction({
        evidence: many,
        decision: {
          id: "decision",
          statement: "Route deliveries through the west bay",
          sources: [{ messageId: "message-1", quote: null }],
          contributors: [],
          category: "process",
          impactDomains: [],
          evidenceIds: many.slice(0, 8).map((item) => item.id),
          goalIds: ["goal-1"],
        },
        unresolvedQuestions: [
          {
            id: "question-1",
            statement: "q",
            sources: [{ messageId: "message-1", quote: null }],
            contributors: [],
          },
        ],
      }),
    );

    expect(projection.governingDecision.statement).toContain("west bay");
    expect(projection.coreEvidence.evidence).toHaveLength(COMPOSITION_BUDGET.maxCoreEvidence);
  });

  it("keeps a grounded disposition reason even without reason evidence", () => {
    const { projection } = prepareDecisionComposition(
      extraction({
        options: [
          option({ id: "option-1", disposition: "chosen" }),
          option({
            id: "option-2",
            disposition: "rejected",
            dispositionReason: "Future deploy steps could violate the ordering.",
          }),
        ],
      }),
    );

    expect(projection.alternatives[0]?.option.dispositionReason).toBe(
      "Future deploy steps could violate the ordering.",
    );
    expect(projection.alternatives[0]?.reasonEvidence).toEqual([]);
  });

  it("raises a structured defect when validated extraction invariants are bypassed", () => {
    const valid = extraction();
    const invalid = {
      ...valid,
      members: [],
      decision: {
        ...valid.decision,
        contributors: [{ memberId: "member-1", kind: "proposed" as const }],
      },
    };

    expect(() => prepareDecisionComposition(invalid)).toThrow(CompositionMemberNotRegisteredError);
  });

  it("keeps persistent identifiers and source metadata out of the model input", () => {
    const { handles, projection } = prepareDecisionComposition(extraction());
    const serialized = JSON.stringify(projection);

    expect(projection.members.map((member) => member.memberId)).toEqual(["m1"]);
    expect(projection.governingDecision.id).toBe("d");
    expect(projection.coreEvidence.goals.map((item) => item.id)).toEqual(["g1"]);
    expect(projection.coreEvidence.evidence.map((item) => item.id)).toEqual(["e1"]);
    expect(serialized).not.toContain("message-1");
    expect(serialized).not.toContain("sources");
    expect(serialized).not.toContain("sourceMessageIds");
    expect(() =>
      handles.intern({
        kind: "evidence",
        identity: "late",
        value: { persistentId: "late" },
      }),
    ).toThrow("Handle registry is sealed");
  });
});
