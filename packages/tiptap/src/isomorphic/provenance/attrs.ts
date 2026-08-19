import type { JSONContent } from "@tiptap/core";
import { Either, Schema } from "effect";

export const PROVENANCE_SOURCE_KINDS = ["post", "reply"] as const;

export const ProvenanceSourceKindSchema = Schema.Literal(...PROVENANCE_SOURCE_KINDS);

export type ProvenanceSourceKind = typeof ProvenanceSourceKindSchema.Type;

/**
 * The kind belongs on each source, not on the mark: one sentence can cite the opening post and a
 * reply together, and they resolve from different tables.
 */
export const ProvenanceSourceSchema = Schema.Struct({
  kind: ProvenanceSourceKindSchema,
  ref: Schema.String.pipe(Schema.nonEmptyString()),
  quote: Schema.NullOr(Schema.String.pipe(Schema.nonEmptyString())),
});

export const ProvenanceAttrsSchema = Schema.Struct({
  sources: Schema.Array(ProvenanceSourceSchema).pipe(Schema.minItems(1)),
});

export type ProvenanceAttrs = typeof ProvenanceAttrsSchema.Type;
export type ProvenanceSource = typeof ProvenanceSourceSchema.Type;
export type ProvenanceMarks = NonNullable<JSONContent["marks"]>;

export const decodeProvenanceAttrs = Schema.decodeUnknownEither(ProvenanceAttrsSchema, {
  errors: "all",
});

const ProvenanceSourcesAttributeSchema = Schema.NullOr(Schema.parseJson());

export const provenanceAttrsFromHtml = (element: HTMLElement): Record<string, unknown> => ({
  sources: Either.getOrNull(
    Schema.decodeEither(ProvenanceSourcesAttributeSchema)(
      element.getAttribute("data-provenance-sources"),
    ),
  ),
});

export const provenanceAttrsToHtml = (attrs: ProvenanceAttrs) => ({
  "data-provenance": "",
  "data-provenance-sources": JSON.stringify(attrs.sources),
});

export const provenanceMark = (sources: ReadonlyArray<ProvenanceSource>): ProvenanceMarks =>
  sources.length === 0 ? [] : [{ type: "provenance", attrs: { sources } }];

export const provenanceMarksOf = (node: JSONContent) =>
  (node.marks ?? []).filter((mark) => mark.type === "provenance");
