import type { DecisionCompositionWire, DecisionEvidenceRef } from "#schemas";
import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type { DecisionCompositionProjection } from "./projection";
import type { DecisionRefKey, PreparedDecisionComposition } from "./types";
import { Array, Effect, HashSet, pipe } from "effect";
import { DecisionCompositionContext } from "#composition/context";
import { checked, finishChecked, makeDecisionValidationIssue } from "#shared/validation";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { brandValidatedDecisionComposition } from "./types";

const projectedEvidenceRefs = (projection: DecisionCompositionProjection) =>
  HashSet.fromIterable([
    decisionEvidenceRefKey({ type: "decision", id: projection.governingDecision.id }),
    ...Array.map(projection.coreEvidence.goals, (item) =>
      decisionEvidenceRefKey({ type: "goal", id: item.id }),
    ),
    ...Array.map(projection.coreEvidence.evidence, (item) =>
      decisionEvidenceRefKey({ type: "evidence", id: item.id }),
    ),
    ...pipe(
      projection.alternatives,
      Array.flatMap((alternative) => [
        decisionEvidenceRefKey({ type: "option", id: alternative.option.id }),
        ...Array.map(alternative.reasonEvidence, (item) =>
          decisionEvidenceRefKey({ type: "evidence", id: item.id }),
        ),
      ]),
    ),
    ...Array.map(projection.scope.unresolvedQuestions, (item) =>
      decisionEvidenceRefKey({ type: "unresolved_question", id: item.id }),
    ),
    ...Array.map(projection.optionalContext, (item) =>
      decisionEvidenceRefKey({ type: "evidence", id: item.id }),
    ),
  ]);

const issue = (
  code: DecisionValidationIssue["code"],
  path: DecisionValidationPath,
  message: string,
) => makeDecisionValidationIssue({ code, path, message });

interface ReferenceIssuesOptions {
  readonly path: DecisionValidationPath;
  readonly prepared: PreparedDecisionComposition;
  readonly projected: HashSet.HashSet<DecisionRefKey>;
  readonly reference: DecisionEvidenceRef;
}

const referenceIssues = ({ path, prepared, projected, reference }: ReferenceIssuesOptions) => {
  const key = decisionEvidenceRefKey(reference);

  if (HashSet.has(projected, key)) return [];

  return [
    prepared.graph.nodes.has(key) || !prepared.graph.hasNodeId(reference.id)
      ? issue("unknown_reference", path, "Unknown reference")
      : issue("unknown_reference", path, "Reference type does not match the supplied node"),
  ];
};

export const decodeDecisionComposition = Effect.fn("decision.decodeComposition")(function* (
  wire: DecisionCompositionWire,
) {
  const prepared = yield* DecisionCompositionContext;

  const projected = projectedEvidenceRefs(prepared.projection);
  const segments = [
    ...Array.map(wire.summary, (segment, index) => ({
      segment,
      path: ["summary", index] satisfies DecisionValidationPath,
    })),
    ...pipe(
      wire.context,
      Array.flatMap((section, sectionIndex) =>
        Array.map(section.content, (segment, contentIndex) => ({
          segment,
          path: ["context", sectionIndex, "content", contentIndex] satisfies DecisionValidationPath,
        })),
      ),
    ),
  ];
  const issues = Array.flatMap(segments, ({ path, segment }) => {
    if (segment.type === "member") {
      if (!prepared.graph.members.has(segment.memberId)) {
        return [issue("unknown_reference", [...path, "memberId"], "Unknown reference")];
      }

      return prepared.graph.hasContributor(segment.memberId)
        ? []
        : [
            issue(
              "unknown_reference",
              [...path, "memberId"],
              "Member did not contribute to the supplied graph",
            ),
          ];
    }

    const keys = Array.map(segment.evidence, decisionEvidenceRefKey);
    const duplicateIssues =
      HashSet.size(HashSet.fromIterable(keys)) === keys.length
        ? []
        : [
            issue(
              "composition_invariant",
              [...path, "evidence"],
              "A text segment repeats the same evidence reference",
            ),
          ];
    const invalidReferenceIssues = Array.flatMap(segment.evidence, (reference, index) =>
      referenceIssues({
        path: [...path, "evidence", index],
        prepared,
        projected,
        reference,
      }),
    );

    return [...duplicateIssues, ...invalidReferenceIssues];
  });
  const composition = brandValidatedDecisionComposition({
    schemaVersion: "1",
    ...wire,
  });

  return yield* finishChecked(checked(composition, issues));
});
