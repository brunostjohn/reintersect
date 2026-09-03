import type { DecidedDecisionExtraction } from "#schemas";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareDecisionComposition } from "./context";
import { COMPOSITION_BUDGET } from "./projection";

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
  sourceMessageIds: ["message-1"],
  contributors: [],
  successCriteria: null,
  successCriteriaSources: null,
});

const option = (id: string, disposition: "chosen" | "rejected", reasonEvidenceIds: string[]) => ({
  id,
  statement: `option ${id}`,
  sourceMessageIds: ["message-1"],
  disposition,
  contributors: [],
  dispositionReason: null,
  dispositionSources: [],
  reasonEvidenceIds,
});

const extraction = (overrides: Partial<DecidedDecisionExtraction> = {}) =>
  ({
    schemaVersion: "1",
    outcome: "decided",
    members: [{ memberId: "member-1", displayName: "Mara" }],
    decision: {
      id: "decision",
      statement: "Route deliveries through the west bay",
      sourceMessageIds: ["message-1"],
      contributors: [],
      evidenceIds: ["evidence-1"],
      goalIds: ["goal-1"],
    },
    goals: [goal("goal-1")],
    evidence: [evidence("evidence-1", "referenced"), evidence("evidence-2", "unreferenced")],
    options: [option("option-1", "chosen", []), option("option-2", "rejected", ["evidence-2"])],
    actionItems: [],
    reviewTriggers: [],
    unresolvedQuestions: [],
    relatedMembers: [],
    ...overrides,
  }) as unknown as DecidedDecisionExtraction;

describe("buildCompositionProjection", () => {
  it.effect(
    "routes decision-referenced evidence to coreEvidence and the rest to optionalContext",
    () =>
      Effect.gen(function* () {
        const { projection } = yield* prepareDecisionComposition(extraction());

        expect(projection.coreEvidence.evidence.map((item) => item.id)).toEqual(["evidence-1"]);
        expect(projection.coreEvidence.goals.map((item) => item.id)).toEqual(["goal-1"]);
        expect(projection.optionalContext).toEqual([]);
      }),
  );

  it.effect(
    "keeps only non-chosen options as alternatives and resolves their reason evidence",
    () =>
      Effect.gen(function* () {
        const { projection } = yield* prepareDecisionComposition(extraction());

        expect(projection.alternatives).toHaveLength(1);
        expect(projection.alternatives[0]?.option.id).toBe("option-2");
        expect(projection.alternatives[0]?.reasonEvidence.map((item) => item.id)).toEqual([
          "evidence-2",
        ]);
      }),
  );

  it.effect("treats evidence referenced only by an alternative as referenced, not optional", () =>
    Effect.gen(function* () {
      const { projection } = yield* prepareDecisionComposition(extraction());

      expect(projection.optionalContext.map((item) => item.id)).not.toContain("evidence-2");
    }),
  );

  it.effect("drops unreferenced evidence into optionalContext", () =>
    Effect.gen(function* () {
      const { projection } = yield* prepareDecisionComposition(
        extraction({
          options: [option("option-1", "chosen", [])] as never,
        }),
      );

      expect(projection.optionalContext.map((item) => item.id)).toEqual(["evidence-2"]);
    }),
  );

  it.effect("ignores edges pointing at nodes that do not exist", () =>
    Effect.gen(function* () {
      const { projection } = yield* prepareDecisionComposition(
        extraction({
          decision: {
            id: "decision",
            statement: "Route deliveries through the west bay",
            sourceMessageIds: ["message-1"],
            contributors: [],
            evidenceIds: ["evidence-1", "missing"],
            goalIds: ["missing-goal"],
          } as never,
        }),
      );

      expect(projection.coreEvidence.evidence.map((item) => item.id)).toEqual(["evidence-1"]);
      expect(projection.coreEvidence.goals).toEqual([]);
    }),
  );

  it.effect("trims optional context first when the projection exceeds the item budget", () =>
    Effect.gen(function* () {
      const many = Array.from({ length: 12 }, (_, index) => evidence(`evidence-${index}`, "item"));
      const { projection } = yield* prepareDecisionComposition(
        extraction({
          evidence: many as never,
          decision: {
            id: "decision",
            statement: "Route deliveries through the west bay",
            sourceMessageIds: ["message-1"],
            contributors: [],
            evidenceIds: many.slice(0, 8).map((item) => item.id),
            goalIds: ["goal-1"],
          } as never,
          options: [] as never,
        }),
      );

      expect(projection.coreEvidence.evidence).toHaveLength(COMPOSITION_BUDGET.maxCoreEvidence);
      expect(projection.optionalContext.length).toBeLessThanOrEqual(
        COMPOSITION_BUDGET.maxOptionalContext,
      );
    }),
  );

  it.effect("never trims the governing decision or its core evidence", () =>
    Effect.gen(function* () {
      const many = Array.from({ length: 30 }, (_, index) => evidence(`evidence-${index}`, "item"));
      const { projection } = yield* prepareDecisionComposition(
        extraction({
          evidence: many as never,
          decision: {
            id: "decision",
            statement: "Route deliveries through the west bay",
            sourceMessageIds: ["message-1"],
            contributors: [],
            evidenceIds: many.slice(0, 8).map((item) => item.id),
            goalIds: ["goal-1"],
          } as never,
          unresolvedQuestions: [
            {
              id: "question-1",
              statement: "q",
              sourceMessageIds: ["message-1"],
              contributors: [],
            },
          ] as never,
        }),
      );

      expect(projection.governingDecision.statement).toContain("west bay");
      expect(projection.coreEvidence.evidence).toHaveLength(COMPOSITION_BUDGET.maxCoreEvidence);
    }),
  );
});
