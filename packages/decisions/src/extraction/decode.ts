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
import { deriveRelatedMembers } from "./relations";
import { assignStoredIds, checkedValues, storedIdRefs, withStoredIds } from "./storage";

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
    const resolved = memberHandles.wire;
    const grounding = validateExtractionGrounding(prepared.index, resolved);
    const storedGoalIds = assignStoredIds(resolved.goals);
    const storedEvidenceIds = assignStoredIds(resolved.evidence);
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
      entities: withStoredIds(assignStoredIds(resolved.entities), resolved.entities),
      evidence: withStoredIds(storedEvidenceIds, checkedValues(grounding.evidenceResults)),
      options: Array.map(
        withStoredIds(assignStoredIds(resolved.options), checkedValues(grounding.optionResults)),
        (option) =>
          option.disposition === "chosen"
            ? option
            : {
                ...option,
                reasonEvidenceIds: storedIdRefs(storedEvidenceIds, option.reasonEvidenceIds),
              },
      ),
      actionItems: Array.map(normalizeActionItems(resolved.actionItems), (item) => ({
        ...item,
        id: createId(),
      })),
      reviewTriggers: Array.map(resolved.reviewTriggers, (item) => ({ ...item, id: createId() })),
      unresolvedQuestions: withStoredIds(
        assignStoredIds(resolved.unresolvedQuestions),
        checkedValues(grounding.questionResults),
      ),
    };
    const extraction = {
      schemaVersion: "1" as const,
      members: prepared.conversation.members,
      ...normalized,
      relatedMembers: deriveRelatedMembers(prepared.index, normalized),
    } satisfies DecisionExtraction;
    const memberResolutionPaths = Array.map(memberHandles.issues, (issue) => issue.path);
    const downstreamIssues = Array.filter(
      [
        ...Array.flatMap(grounding.results, (result) => result.issues),
        ...decidedExtractionInvariants(extraction),
      ],
      (issue) =>
        issue.code !== "unknown_reference" ||
        !Array.some(memberResolutionPaths, (path) => pathsMatch(path, issue.path)),
    );
    const issues = dedupeDecisionValidationIssues([...memberHandles.issues, ...downstreamIssues]);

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
