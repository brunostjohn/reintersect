import type { DecisionComposition, DecisionCompositionWire, DecisionExtraction } from "#schemas";
import type { DecisionCompositionProjection } from "./projection";
import { Array, Effect, HashSet, pipe, Schema } from "effect";
import { requireDecisionReference } from "#shared/referenceValidation";
import { DecisionExtractionShapeError } from "#shared/validationError";
import { decisionEvidenceRefKey } from "./evidenceReference";
import { buildCompositionProjection } from "./projection";
import { CompositionTitleSchema } from "./schemas";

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
      const keys = Array.map(segment.evidence, decisionEvidenceRefKey);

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

  const title = yield* Schema.decode(CompositionTitleSchema)(wire.title).pipe(
    Effect.catchTag(
      "ParseError",
      () =>
        new DecisionExtractionShapeError({
          field: "composition.title",
          reason: "The title must contain text and fit the composition title limit",
        }),
    ),
  );

  if (title !== wire.title) {
    yield* Effect.annotateCurrentSpan({ compositionTitleNormalized: true });
  }

  return {
    schemaVersion: "1",
    ...wire,
    title,
  } satisfies DecisionComposition;
});
