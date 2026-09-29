import { Array, Effect, ParseResult, pipe, Schema, String } from "effect";
import { DecisionObjectReferenceKindSchema } from "#conversation/schemas";
import {
  IdentifierSchema,
  NarrativeTextSchema,
  ReferenceIdentifierSchema,
} from "#shared/schemaPrimitives";

export const DecisionEvidenceTypeSchema = Schema.Literal(
  "decision",
  "goal",
  "evidence",
  "option",
  "unresolved_question",
);

export const DecisionEvidenceRefSchema = Schema.Struct({
  type: DecisionEvidenceTypeSchema,
  id: IdentifierSchema,
});

export const DecisionCompositionSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: NarrativeTextSchema,
    evidence: Schema.Array(DecisionEvidenceRefSchema).pipe(Schema.maxItems(8)),
  }),
  Schema.Struct({
    type: Schema.Literal("member"),
    memberId: IdentifierSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("reference"),
    kind: DecisionObjectReferenceKindSchema,
    referenceId: ReferenceIdentifierSchema,
  }),
);

export const DecisionCompositionModelSegmentSchema = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("text"),
    text: NarrativeTextSchema,
    refs: Schema.Array(IdentifierSchema).pipe(Schema.maxItems(8)),
  }),
  Schema.Struct({
    type: Schema.Literal("member"),
    memberId: IdentifierSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("reference"),
    referenceId: IdentifierSchema,
  }),
);

const DecisionContextSectionSchema = Schema.Struct({
  title: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(80)),
  content: Schema.Array(DecisionCompositionSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
});

const DecisionCompositionModelContextSectionSchema = Schema.Struct({
  title: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(80)),
  content: Schema.Array(DecisionCompositionModelSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
});

export const COMPOSITION_TITLE_MAX_LENGTH = 120;

const CompositionTitleTextSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(COMPOSITION_TITLE_MAX_LENGTH),
);

export const CompositionTitleSchema = Schema.transformOrFail(
  CompositionTitleTextSchema,
  CompositionTitleTextSchema,
  {
    strict: true,
    decode: (title) => {
      const parts = pipe(
        title,
        String.split(";"),
        Array.map(String.trim),
        Array.filter(String.isNonEmpty),
      );
      const spaced = Array.join(parts, ", ");
      const normalized =
        spaced.length <= COMPOSITION_TITLE_MAX_LENGTH ? spaced : Array.join(parts, ",");

      return normalized === title
        ? ParseResult.succeed(normalized)
        : Effect.as(Effect.annotateCurrentSpan({ compositionTitleNormalized: true }), normalized);
    },
    encode: (title) => ParseResult.succeed(title),
  },
);

export const DecisionCompositionWireSchema = Schema.Struct({
  title: CompositionTitleSchema,
  summary: Schema.Array(DecisionCompositionSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
  context: Schema.Array(DecisionContextSectionSchema).pipe(Schema.maxItems(5)),
}).annotations({ identifier: "DecisionComposition" });

export const DecisionCompositionModelOutputSchema = Schema.Struct({
  title: CompositionTitleSchema,
  summary: Schema.Array(DecisionCompositionModelSegmentSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(20),
  ),
  context: Schema.Array(DecisionCompositionModelContextSectionSchema).pipe(Schema.maxItems(5)),
}).annotations({ identifier: "DecisionCompositionModelOutput" });

export const DecisionCompositionSchema = Schema.extend(
  DecisionCompositionWireSchema,
  Schema.Struct({ schemaVersion: Schema.Literal("1") }),
);

export type DecisionCompositionWire = typeof DecisionCompositionWireSchema.Type;
export type DecisionCompositionModelOutput = typeof DecisionCompositionModelOutputSchema.Type;
export type DecisionComposition = typeof DecisionCompositionSchema.Type;
export type DecisionCompositionSegment = typeof DecisionCompositionSegmentSchema.Type;
export type DecisionCompositionModelSegment = typeof DecisionCompositionModelSegmentSchema.Type;
export type DecisionEvidenceRef = typeof DecisionEvidenceRefSchema.Type;
