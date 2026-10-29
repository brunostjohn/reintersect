import type { JSONContent } from "@tiptap/core";
import { StoryGateSchema } from "@reintersect/effect/schema/stories";
import { Either, Schema } from "effect";

export const PROVENANCE_MESSAGE_SOURCE_KINDS = [
  "post",
  "reply",
  "resolution_note",
  "chat_message",
  "dm_message",
  "decision",
  "agent_message",
  "coding_session",
] as const;

export const PROVENANCE_RESOURCE_PART_KINDS = ["body", "comment", "summary", "transcript"] as const;

const NonEmptyText = Schema.String.pipe(Schema.nonEmptyString());

const HttpUrl = Schema.String.pipe(Schema.pattern(/^https?:\/\/[^\s]+$/i));

const gateField = { gate: Schema.optional(StoryGateSchema) };

export const ProvenanceMessageSourceKindSchema = Schema.Literal(...PROVENANCE_MESSAGE_SOURCE_KINDS);

export const ProvenanceResourcePartKindSchema = Schema.Literal(...PROVENANCE_RESOURCE_PART_KINDS);

export const ProvenanceResourceProviderSchema = Schema.Literal(
  "linear",
  "github",
  "granola",
  "web",
);

export const ProvenanceMessageSourceSchema = Schema.Struct({
  kind: ProvenanceMessageSourceKindSchema,
  ref: NonEmptyText,
  quote: Schema.NullOr(NonEmptyText),
  ...gateField,
});

const ProvenanceExternalResourceSourceSchema = Schema.Struct({
  kind: Schema.Literal("resource"),
  provider: ProvenanceResourceProviderSchema,
  ref: NonEmptyText,
  label: NonEmptyText,
  url: HttpUrl,
  part: Schema.Struct({
    partId: NonEmptyText,
    kind: ProvenanceResourcePartKindSchema,
    url: Schema.NullOr(HttpUrl),
    author: Schema.NullOr(NonEmptyText),
    bot: Schema.Boolean,
  }),
  quote: NonEmptyText,
  excerpt: Schema.optional(NonEmptyText),
  via: Schema.NullOr(
    Schema.Struct({
      kind: ProvenanceMessageSourceKindSchema,
      ref: NonEmptyText,
    }),
  ),
  ...gateField,
});

export const ProvenanceCallMetadataSchema = Schema.Struct({
  callId: NonEmptyText,
  transcriptVersion: Schema.Int.pipe(Schema.nonNegative()),
  segmentId: NonEmptyText,
  seq: Schema.Int.pipe(Schema.nonNegative()),
  participantId: NonEmptyText,
  speakerKind: Schema.Literal("member", "guest", "agent"),
  startMs: Schema.Int.pipe(Schema.nonNegative()),
  endMs: Schema.Int.pipe(Schema.nonNegative()),
}).pipe(Schema.filter(({ startMs, endMs }) => endMs >= startMs));

export const ProvenanceCallResourceSourceSchema = Schema.Struct({
  ...ProvenanceExternalResourceSourceSchema.fields,
  provider: Schema.Literal("reintersect"),
  part: Schema.Struct({
    ...ProvenanceExternalResourceSourceSchema.fields.part.fields,
    kind: Schema.Literal("transcript"),
    call: ProvenanceCallMetadataSchema,
  }),
});

export const ProvenanceResourceSourceSchema = Schema.Union(
  ProvenanceExternalResourceSourceSchema,
  ProvenanceCallResourceSourceSchema,
);

export const ProvenanceSourceSchema = Schema.Union(
  ProvenanceMessageSourceSchema,
  ProvenanceResourceSourceSchema,
);

export const ProvenanceAttrsSchema = Schema.Struct({
  sources: Schema.Array(ProvenanceSourceSchema).pipe(Schema.minItems(1)),
});

export const ProvenanceMarkSchema = Schema.Struct({
  type: Schema.Literal("provenance"),
  attrs: ProvenanceAttrsSchema,
});

export const ProvenanceMarksSchema = Schema.mutable(Schema.Array(ProvenanceMarkSchema));

export type ProvenanceMessageSourceKind = typeof ProvenanceMessageSourceKindSchema.Type;
export type ProvenanceResourcePartKind = typeof ProvenanceResourcePartKindSchema.Type;
export type ProvenanceMessageSource = typeof ProvenanceMessageSourceSchema.Type;
export type ProvenanceCallMetadata = typeof ProvenanceCallMetadataSchema.Type;
export type ProvenanceCallResourceSource = typeof ProvenanceCallResourceSourceSchema.Type;
export type ProvenanceExternalResourceSource = typeof ProvenanceExternalResourceSourceSchema.Type;
export type ProvenanceResourceSource = typeof ProvenanceResourceSourceSchema.Type;
export type ProvenanceSource = typeof ProvenanceSourceSchema.Type;
export type ProvenanceSourceKind = ProvenanceSource["kind"];
export type ProvenanceAttrs = typeof ProvenanceAttrsSchema.Type;
export type ProvenanceMark = typeof ProvenanceMarkSchema.Type;
export type ProvenanceMarks = typeof ProvenanceMarksSchema.Type;

export const provenanceMarksEquivalence = Schema.equivalence(ProvenanceMarksSchema);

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
