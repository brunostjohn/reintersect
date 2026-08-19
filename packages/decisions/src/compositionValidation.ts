import type { DecisionCompositionProjection } from "./compositionProjection";
import type {
  DecisionComposition,
  DecisionCompositionWire,
  DecisionEvidenceRef,
  DecisionExtraction,
} from "./schemas";
import { Array, Effect, HashSet, pipe } from "effect";
import { buildCompositionProjection } from "./compositionProjection";
import { requireDecisionReference } from "./referenceValidation";
import { COMPOSITION_TITLE_MAX_LENGTH } from "./schemas";
import { DecisionExtractionShapeError } from "./validationError";

export const evidenceRefKey = (ref: DecisionEvidenceRef) => `${ref.type}:${ref.id}`;

const projectedEvidenceRefs = (projection: DecisionCompositionProjection) =>
  HashSet.fromIterable([
    evidenceRefKey({ type: "decision", id: projection.governingDecision.id }),
    ...Array.map(projection.coreEvidence.goals, (item) =>
      evidenceRefKey({ type: "goal", id: item.id }),
    ),
    ...Array.map(projection.coreEvidence.evidence, (item) =>
      evidenceRefKey({ type: "evidence", id: item.id }),
    ),
    ...pipe(
      projection.alternatives,
      Array.flatMap((alternative) => [
        evidenceRefKey({ type: "option", id: alternative.option.id }),
        ...Array.map(alternative.reasonEvidence, (item) =>
          evidenceRefKey({ type: "evidence", id: item.id }),
        ),
      ]),
    ),
    ...Array.map(projection.scope.unresolvedQuestions, (item) =>
      evidenceRefKey({ type: "unresolved_question", id: item.id }),
    ),
    ...Array.map(projection.optionalContext, (item) =>
      evidenceRefKey({ type: "evidence", id: item.id }),
    ),
  ]);

const normalizeCompositionTitle = (title: string) => {
  const stripped = title.trim().replace(/\s*;+\s*$/u, "");
  const spaced = stripped.replace(/\s*;+\s*/gu, ", ");
  const normalized =
    spaced.length <= COMPOSITION_TITLE_MAX_LENGTH ? spaced : stripped.replace(/\s*;+\s*/gu, ",");

  return normalized.length === 0 ? title : normalized;
};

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
  const segments = Array.flatten([
    wire.summary,
    ...Array.map(wire.context, (section) => section.content),
  ]);
  const memberSegments = Array.filter(segments, (segment) => segment.type === "member");

  yield* Effect.forEach(memberSegments, (segment) =>
    Effect.all([
      requireDecisionReference({
        references: memberIds,
        field: "composition.memberId",
        value: segment.memberId,
      }),
      requireDecisionReference({
        references: contributingMemberIds,
        field: "composition.contributors.memberId",
        value: segment.memberId,
      }),
    ]),
  );

  const projection = buildCompositionProjection(extraction);
  const projected = projectedEvidenceRefs(projection);
  const textSegments = Array.filter(segments, (segment) => segment.type === "text");

  yield* Effect.forEach(textSegments, (segment, index) =>
    Effect.gen(function* () {
      const keys = Array.map(segment.evidence, evidenceRefKey);

      if (HashSet.size(HashSet.fromIterable(keys)) !== keys.length) {
        return yield* new DecisionExtractionShapeError({
          field: `composition.segments.${index}.evidence`,
          reason: "A text segment repeats the same evidence reference",
        });
      }

      yield* Effect.forEach(keys, (key) =>
        requireDecisionReference({
          references: projected,
          field: `composition.segments.${index}.evidence`,
          value: key,
        }),
      );
    }),
  );

  const title = normalizeCompositionTitle(wire.title);

  if (title !== wire.title) {
    yield* Effect.annotateCurrentSpan({ compositionTitleNormalized: true });
  }

  return {
    schemaVersion: "1",
    ...wire,
    title,
  } satisfies DecisionComposition;
});
