import type { DecisionComposition, DecisionCompositionWire, DecisionExtraction } from "#schemas";
import type { DecisionCompositionProjection } from "./projection";
import { Array, Effect, HashSet, pipe } from "effect";
import { requireDecisionReference } from "#shared/referenceValidation";
import { makeDecisionValidationIssue } from "#shared/validation";
import { DecisionExtractionShapeError } from "#shared/validationError";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { buildCompositionProjection } from "./projection";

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

export const normalizeDecisionComposition = Effect.fn("decision.normalizeComposition")(function* (
  extraction: Extract<DecisionExtraction, { outcome: "decided" }>,
  wire: DecisionCompositionWire,
) {
  const memberIds = HashSet.fromIterable(Array.map(extraction.members, (item) => item.memberId));
  const contributingMemberIds = pipe(
    [
      extraction.decision,
      ...extraction.goals,
      ...extraction.evidence,
      ...extraction.options,
      ...extraction.unresolvedQuestions,
    ],
    Array.flatMap((item) => Array.map(item.contributors, (contributor) => contributor.memberId)),
    HashSet.fromIterable,
  );
  const segments = [
    ...Array.map(wire.summary, (segment, index) => ({
      segment,
      path: ["summary", index],
    })),
    ...pipe(
      wire.context,
      Array.flatMap((section, sectionIndex) =>
        Array.map(section.content, (segment, contentIndex) => ({
          segment,
          path: ["context", sectionIndex, "content", contentIndex],
        })),
      ),
    ),
  ];
  yield* Effect.forEach(segments, ({ path, segment }) =>
    segment.type === "member"
      ? Effect.all([
          requireDecisionReference({
            isKnown: HashSet.has(memberIds, segment.memberId),
            path: [...path, "memberId"],
          }),
          requireDecisionReference({
            isKnown: HashSet.has(contributingMemberIds, segment.memberId),
            path: [...path, "memberId"],
          }),
        ])
      : Effect.void,
  );

  const projection = buildCompositionProjection(extraction);
  const projected = projectedEvidenceRefs(projection);
  yield* Effect.forEach(segments, ({ path, segment }) =>
    segment.type === "text"
      ? Effect.gen(function* () {
          const keys = Array.map(segment.evidence, decisionEvidenceRefKey);

          if (HashSet.size(HashSet.fromIterable(keys)) !== keys.length) {
            return yield* new DecisionExtractionShapeError({
              issue: makeDecisionValidationIssue({
                code: "composition_invariant",
                path: [...path, "evidence"],
                message: "A text segment repeats the same evidence reference",
              }),
            });
          }

          yield* Effect.forEach(keys, (key) =>
            requireDecisionReference({
              isKnown: HashSet.has(projected, key),
              path: [...path, "evidence"],
            }),
          );
        })
      : Effect.void,
  );

  return {
    schemaVersion: "1",
    ...wire,
  } satisfies DecisionComposition;
});
