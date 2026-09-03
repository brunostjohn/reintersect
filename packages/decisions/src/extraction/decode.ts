import type { PreparedDecisionConversation } from "#conversation/index";
import type { DecisionConversation, DecisionExtraction, DecisionExtractionWire } from "#schemas";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { dedupeDecisionValidationIssues } from "#shared/validation";
import { DecisionValidationError } from "#shared/validationError";
import { normalizeActionItems } from "./fieldValidation";
import { validateExtractionGrounding } from "./grounding";
import { decidedExtractionInvariants } from "./invariants";
import { deriveRelatedMembers } from "./relations";
import { assignStoredIds, checkedValues, storedIdRefs, withStoredIds } from "./storage";

export const decodePreparedDecisionExtraction = Effect.fn("decision.decodePreparedExtraction")(
  function* (prepared: PreparedDecisionConversation, wire: DecisionExtractionWire) {
    if (wire.outcome === "insufficient") {
      return {
        schemaVersion: "1",
        outcome: "insufficient",
        reason: wire.reason,
      } satisfies DecisionExtraction;
    }

    const grounding = validateExtractionGrounding(prepared.index, wire);
    const storedGoalIds = assignStoredIds(wire.goals);
    const storedEvidenceIds = assignStoredIds(wire.evidence);
    const decision = grounding.decisionResult.value;
    const normalized = {
      outcome: "decided" as const,
      decision: {
        ...decision,
        id: createId(),
        evidenceIds: storedIdRefs(storedEvidenceIds, decision.evidenceIds),
        goalIds: storedIdRefs(storedGoalIds, decision.goalIds),
      },
      goals: withStoredIds(storedGoalIds, checkedValues(grounding.goalResults)),
      entities: withStoredIds(assignStoredIds(wire.entities), wire.entities),
      evidence: withStoredIds(storedEvidenceIds, checkedValues(grounding.evidenceResults)),
      options: Array.map(
        withStoredIds(assignStoredIds(wire.options), checkedValues(grounding.optionResults)),
        (option) =>
          option.disposition === "chosen"
            ? option
            : {
                ...option,
                reasonEvidenceIds: storedIdRefs(storedEvidenceIds, option.reasonEvidenceIds),
              },
      ),
      actionItems: Array.map(normalizeActionItems(wire.actionItems), (item) => ({
        ...item,
        id: createId(),
      })),
      reviewTriggers: Array.map(wire.reviewTriggers, (item) => ({ ...item, id: createId() })),
      unresolvedQuestions: withStoredIds(
        assignStoredIds(wire.unresolvedQuestions),
        checkedValues(grounding.questionResults),
      ),
    };
    const extraction = {
      schemaVersion: "1" as const,
      members: prepared.conversation.members,
      ...normalized,
      relatedMembers: deriveRelatedMembers(prepared.index, normalized),
    } satisfies DecisionExtraction;
    const issues = dedupeDecisionValidationIssues([
      ...Array.flatMap(grounding.results, (result) => result.issues),
      ...decidedExtractionInvariants(extraction),
    ]);

    if (Array.isNonEmptyReadonlyArray(issues)) {
      return yield* new DecisionValidationError({ issues });
    }

    return extraction;
  },
);

export const decodeDecisionExtraction = Effect.fn("decision.decodeExtraction")(function* (
  conversation: DecisionConversation,
  wire: DecisionExtractionWire,
) {
  const prepared = yield* prepareDecisionConversation(conversation);

  return yield* decodePreparedDecisionExtraction(prepared, wire);
});
