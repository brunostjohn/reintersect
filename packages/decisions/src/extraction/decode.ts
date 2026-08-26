import type { DecisionConversation, DecisionExtraction, DecisionExtractionWire } from "#schemas";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect, Either, type Schema } from "effect";
import { conversationInvariants } from "#conversation/invariants";
import { DecisionExtractionValidationError } from "#shared/validationError";
import { normalizeActionItems } from "./fieldValidation";
import { groundingIssueLines, validateExtractionGrounding } from "./grounding";
import { decidedExtractionInvariants } from "./invariants";
import { deriveRelatedMembers } from "./relations";
import { assignStoredIds, storedIdRefs, withFallback, withStoredIds } from "./storage";

const invariantPath = (path: ReadonlyArray<PropertyKey>) =>
  Array.join(
    Array.map(path, (segment, index) =>
      typeof segment === "number" ? `[${segment}]` : `${index === 0 ? "" : "."}${String(segment)}`,
    ),
    "",
  );

const invariantLine = (item: Schema.FilterIssue) => `${invariantPath(item.path)}: ${item.message}`;

export const decodeDecisionExtraction = Effect.fn("decision.decodeExtraction")(function* (
  conversation: DecisionConversation,
  wire: DecisionExtractionWire,
) {
  const conversationIssues = Array.map(
    conversationInvariants(conversation),
    (item) => `conversation.${invariantLine(item)}`,
  );

  if (Array.isNonEmptyReadonlyArray(conversationIssues)) {
    return yield* new DecisionExtractionValidationError({ issues: conversationIssues });
  }

  if (wire.outcome === "insufficient") {
    return {
      schemaVersion: "1",
      outcome: "insufficient",
      reason: wire.reason,
    } satisfies DecisionExtraction;
  }

  const grounding = yield* validateExtractionGrounding(conversation, wire);
  const storedGoalIds = assignStoredIds(wire.goals);
  const storedEvidenceIds = assignStoredIds(wire.evidence);
  const decision = Either.getOrElse(grounding.decisionResult, () => wire.decision);
  const normalized = {
    outcome: "decided" as const,
    decision: {
      ...decision,
      id: createId(),
      evidenceIds: storedIdRefs(storedEvidenceIds, decision.evidenceIds),
      goalIds: storedIdRefs(storedGoalIds, decision.goalIds),
    },
    goals: withStoredIds(storedGoalIds, withFallback(wire.goals, grounding.goalResults)),
    entities: withStoredIds(assignStoredIds(wire.entities), wire.entities),
    evidence: withStoredIds(
      storedEvidenceIds,
      withFallback(wire.evidence, grounding.evidenceResults),
    ),
    options: Array.map(
      withStoredIds(
        assignStoredIds(wire.options),
        withFallback(wire.options, grounding.optionResults),
      ),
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
      withFallback(wire.unresolvedQuestions, grounding.questionResults),
    ),
  };
  const extraction = {
    schemaVersion: "1" as const,
    members: conversation.members,
    ...normalized,
    relatedMembers: deriveRelatedMembers(conversation, normalized),
  } satisfies DecisionExtraction;
  const issues = Array.dedupe([
    ...groundingIssueLines(grounding.results),
    ...Array.map(decidedExtractionInvariants(extraction), invariantLine),
  ]);

  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new DecisionExtractionValidationError({ issues });
  }

  return extraction;
});
