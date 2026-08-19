import type { ProvenanceAttrs, ProvenanceMarks, ProvenanceSource } from "@reintersect/decisions";
import type { JSONContent } from "@tiptap/core";
import { ProvenanceAttrsSchema } from "@reintersect/decisions";
import { Either, Schema } from "effect";

export {
  PROVENANCE_SOURCE_KINDS,
  type ProvenanceAttrs,
  ProvenanceAttrsSchema,
  type ProvenanceMark,
  ProvenanceMarkSchema,
  type ProvenanceMarks,
  ProvenanceMarksSchema,
  type ProvenanceSource,
  type ProvenanceSourceKind,
  ProvenanceSourceKindSchema,
  ProvenanceSourceSchema,
  provenanceMarksEquivalence,
} from "@reintersect/decisions";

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
