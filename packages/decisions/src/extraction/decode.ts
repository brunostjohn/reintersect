import type { DecisionConversation, DecisionExtraction, DecisionExtractionWire } from "#schemas";
import { createId } from "@paralleldrive/cuid2";
import { Array, Effect } from "effect";
import { prepareDecisionConversation } from "#conversation/index";
import { dedupeDecisionValidationIssues } from "#shared/validation";
import { DecisionValidationError } from "#shared/validationError";
import { DecisionExtractionContext, prepareDecisionExtraction } from "./context";
import { normalizeActionItems } from "./fieldValidation";
import { validateExtractionGrounding } from "./grounding";
import { decidedExtractionInvariants } from "./invariants";
import { resolveWireMemberHandles } from "./memberHandles";
import { resolveWireReferenceHandles } from "./referenceHandles";
import { deriveRelatedMembers } from "./relations";
import { assignStoredIds, storedIdRefs, withStoredIds } from "./storage";

const pathsMatch = (left: readonly (string | number)[], right: readonly (string | number)[]) =>
  left.length === right.length && Array.every(left, (segment, index) => segment === right[index]);

export const decodePreparedDecisionExtraction = Effect.fn("decision.decodePreparedExtraction")(
  function* (wire: DecisionExtractionWire) {
    const prepared = yield* DecisionExtractionContext;

    if (wire.outcome === "insufficient") {
      return {
        schemaVersion: "1",
        outcome: "insufficient",
        reason: wire.reason,
      } satisfies DecisionExtraction;
    }

    const memberHandles = resolveWireMemberHandles(prepared.handles, wire);
    const referenceHandles = resolveWireReferenceHandles(prepared.handles, memberHandles.wire);
    const resolved = referenceHandles.wire;
    const grounding = validateExtractionGrounding(prepared.index, resolved);
    const normalizedWire = grounding.value;
    const storedGoalIds = assignStoredIds(normalizedWire.goals);
    const storedEvidenceIds = assignStoredIds(normalizedWire.evidence);
    const { decision } = normalizedWire;
    const normalized = {
      outcome: "decided" as const,
      decision: {
        ...decision,
        id: createId(),
        evidenceIds: storedIdRefs(storedEvidenceIds, decision.evidenceIds),
        goalIds: storedIdRefs(storedGoalIds, decision.goalIds),
      },
      goals: withStoredIds(storedGoalIds, normalizedWire.goals),
      entities: withStoredIds(assignStoredIds(normalizedWire.entities), normalizedWire.entities),
      evidence: withStoredIds(storedEvidenceIds, normalizedWire.evidence),
      options: Array.map(
        withStoredIds(assignStoredIds(normalizedWire.options), normalizedWire.options),
        (option) =>
          option.disposition === "chosen"
            ? option
            : {
                ...option,
                reasonEvidenceIds: storedIdRefs(storedEvidenceIds, option.reasonEvidenceIds),
              },
      ),
      actionItems: Array.map(normalizeActionItems(normalizedWire.actionItems), (item) => ({
        ...item,
        id: createId(),
      })),
      reviewTriggers: Array.map(normalizedWire.reviewTriggers, (item) => ({
        ...item,
        id: createId(),
      })),
      unresolvedQuestions: withStoredIds(
        assignStoredIds(normalizedWire.unresolvedQuestions),
        normalizedWire.unresolvedQuestions,
      ),
    };
    const extraction = {
      schemaVersion: "1" as const,
      members: prepared.conversation.members,
      ...normalized,
      relatedMembers: deriveRelatedMembers(prepared.index, normalized),
    } satisfies DecisionExtraction;
    const handleIssues = [...memberHandles.issues, ...referenceHandles.issues];
    const memberResolutionPaths = Array.map(handleIssues, (issue) => issue.path);
    const downstreamIssues = Array.filter(
      [...grounding.issues, ...decidedExtractionInvariants(extraction)],
      (issue) =>
        issue.code !== "unknown_reference" ||
        !Array.some(memberResolutionPaths, (path) => pathsMatch(path, issue.path)),
    );
    const issues = dedupeDecisionValidationIssues([...handleIssues, ...downstreamIssues]);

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
  const extractionContext = prepareDecisionExtraction(prepared);

  return yield* decodePreparedDecisionExtraction(wire).pipe(
    Effect.provideService(DecisionExtractionContext, extractionContext),
  );
});
