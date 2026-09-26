import { MemoryKindSchema } from "@reintersect/agent-memory/schema";
import { ModelProviderSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";

export const SEARCH_ANSWER_QUERY_MAX_LENGTH = 400;

export const SearchAnswerQuerySchema = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(SEARCH_ANSWER_QUERY_MAX_LENGTH),
);

export const SearchAnswerDecisionCitationSchema = Schema.Struct({
  kind: Schema.Literal("decision"),
  decisionId: Schema.String,
  postId: Schema.String,
  teamSlug: Schema.String,
  title: Schema.String,
  permalink: Schema.String,
});

export type SearchAnswerDecisionCitation = typeof SearchAnswerDecisionCitationSchema.Type;

export const SearchAnswerLinkCitationSchema = Schema.Struct({
  kind: Schema.Literal("link"),
  connectorResourceId: Schema.String,
  webPageId: Schema.String,
  url: Schema.String,
  title: Schema.String,
  siteName: Schema.String,
  snippet: Schema.optional(Schema.String),
  favicon: Schema.optional(Schema.Struct({ id: Schema.String, key: Schema.String })),
});

export type SearchAnswerLinkCitation = typeof SearchAnswerLinkCitationSchema.Type;

export const SearchAnswerCitationSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("memory"),
    memoryId: Schema.String,
    memoryKind: MemoryKindSchema,
    text: Schema.String,
    recordedOn: Schema.Number,
    sourceLabel: Schema.NullOr(Schema.String),
    permalink: Schema.NullOr(Schema.String),
  }),
  SearchAnswerDecisionCitationSchema,
  Schema.Struct({
    kind: Schema.Literal("conversation"),
    conversationId: Schema.String,
    title: Schema.String,
    snippet: Schema.String,
    permalink: Schema.String,
    date: Schema.Number,
  }),
  SearchAnswerLinkCitationSchema,
);

export type SearchAnswerCitation = typeof SearchAnswerCitationSchema.Type;

export const SearchAnswerSchema = Schema.Struct({
  answer: Schema.String,
  citations: Schema.Array(SearchAnswerCitationSchema),
  modelProvider: ModelProviderSchema,
  promptVersion: Schema.String,
  latencyMs: Schema.Number,
});

export type SearchAnswer = typeof SearchAnswerSchema.Type;

export const SearchSettledSchema = Schema.Struct({
  decisions: Schema.Array(SearchAnswerDecisionCitationSchema),
  owners: Schema.Array(
    Schema.Struct({
      memberId: Schema.String,
      name: Schema.String,
      fact: Schema.String,
      memoryId: Schema.String,
    }),
  ),
});

export type SearchSettled = typeof SearchSettledSchema.Type;
