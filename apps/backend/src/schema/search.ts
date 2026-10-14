import { MemoryKindSchema, MemorySourceLinkKindSchema } from "@reintersect/agent-memory/schema";
import { CallSummaryNextStepSchema } from "@reintersect/calls";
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
    sourceKind: Schema.optional(Schema.NullOr(MemorySourceLinkKindSchema)),
    permalink: Schema.NullOr(Schema.String),
  }),
  SearchAnswerDecisionCitationSchema,
  Schema.Struct({
    kind: Schema.Literal("conversation"),
    conversationId: Schema.String,
    conversationKind: Schema.optional(Schema.Literal("agent", "post", "call")),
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

export const SearchAnswerEventSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("sources") }),
  Schema.Struct({ kind: Schema.Literal("answer"), answer: SearchAnswerSchema }),
  Schema.Struct({ kind: Schema.Literal("none") }),
);

export type SearchAnswerEvent = typeof SearchAnswerEventSchema.Type;

export const CallDecisionCitationSchema = Schema.Struct({
  kind: Schema.Literal("call"),
  memoryId: Schema.String,
  callId: Schema.String,
  title: Schema.String,
  permalink: Schema.String,
  decidedOn: Schema.Number,
  sourceLabel: Schema.NullOr(Schema.String),
  quote: Schema.NullOr(Schema.String),
});

export type CallDecisionCitation = typeof CallDecisionCitationSchema.Type;

export const SettledDecisionCitationSchema = Schema.Union(
  SearchAnswerDecisionCitationSchema,
  CallDecisionCitationSchema,
);

export type SettledDecisionCitation = typeof SettledDecisionCitationSchema.Type;

export const SearchSettledSchema = Schema.Struct({
  decisions: Schema.Array(SettledDecisionCitationSchema),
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

export const CallContextCommitmentSchema = Schema.Struct({
  memoryId: Schema.String,
  memberId: Schema.String,
  name: Schema.String,
  text: Schema.String,
  dueAt: Schema.NullOr(Schema.Number),
  permalink: Schema.NullOr(Schema.String),
  sourceLabel: Schema.NullOr(Schema.String),
  quote: Schema.NullOr(Schema.String),
});

export type CallContextCommitment = typeof CallContextCommitmentSchema.Type;

export const CallContextLastCallSchema = Schema.Struct({
  callId: Schema.String,
  title: Schema.NullOr(Schema.String),
  endedAt: Schema.Number,
  headline: Schema.String,
  permalink: Schema.String,
  nextSteps: Schema.Array(CallSummaryNextStepSchema),
});

export type CallContextLastCall = typeof CallContextLastCallSchema.Type;

export const CallRelatedKindSchema = Schema.Literal(
  "decision",
  "commitment",
  "conversation",
  "reply",
  "call",
);

export type CallRelatedKind = typeof CallRelatedKindSchema.Type;

export const CallRelatedSchema = Schema.Struct({
  id: Schema.String,
  kind: CallRelatedKindSchema,
  title: Schema.String,
  quote: Schema.NullOr(Schema.String),
  circleName: Schema.NullOr(Schema.String),
  circleEmoji: Schema.NullOr(Schema.String),
  permalink: Schema.String,
  at: Schema.NullOr(Schema.Number),
});

export type CallRelated = typeof CallRelatedSchema.Type;

export const CallContextSchema = Schema.Struct({
  settled: SearchSettledSchema,
  open: Schema.Array(CallContextCommitmentSchema),
  lastCall: Schema.NullOr(CallContextLastCallSchema),
  topics: Schema.Array(Schema.String),
  related: Schema.Array(CallRelatedSchema),
});

export type CallContext = typeof CallContextSchema.Type;
