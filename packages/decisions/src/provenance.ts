import { Schema } from "effect";

export const PROVENANCE_SOURCE_KINDS = ["post", "reply"] as const;

export const ProvenanceSourceKindSchema = Schema.Literal(...PROVENANCE_SOURCE_KINDS);

export const ProvenanceSourceSchema = Schema.Struct({
  kind: ProvenanceSourceKindSchema,
  ref: Schema.String.pipe(Schema.nonEmptyString()),
  quote: Schema.NullOr(Schema.String.pipe(Schema.nonEmptyString())),
});

export const ProvenanceAttrsSchema = Schema.Struct({
  sources: Schema.Array(ProvenanceSourceSchema).pipe(Schema.minItems(1)),
});

export const ProvenanceMarkSchema = Schema.Struct({
  type: Schema.Literal("provenance"),
  attrs: ProvenanceAttrsSchema,
});

export const ProvenanceMarksSchema = Schema.mutable(Schema.Array(ProvenanceMarkSchema));

export type ProvenanceSourceKind = typeof ProvenanceSourceKindSchema.Type;
export type ProvenanceSource = typeof ProvenanceSourceSchema.Type;
export type ProvenanceAttrs = typeof ProvenanceAttrsSchema.Type;
export type ProvenanceMark = typeof ProvenanceMarkSchema.Type;
export type ProvenanceMarks = typeof ProvenanceMarksSchema.Type;

export const provenanceMarksEquivalence = Schema.equivalence(ProvenanceMarksSchema);
