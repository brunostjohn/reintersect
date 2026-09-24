import { Schema } from "effect";

export const PostReplyHintStatusSchema = Schema.Literal("answered", "none", "failed");

export type PostReplyHintStatus = typeof PostReplyHintStatusSchema.Type;

export const PostReplyHintMemoryCitationSchema = Schema.Struct({
  kind: Schema.Literal("memory"),
  memoryId: Schema.String,
  memoryKind: Schema.String,
  text: Schema.String,
  recordedOn: Schema.Number,
  sourceLabel: Schema.NullOr(Schema.String),
  permalink: Schema.NullOr(Schema.String),
});

export const PostReplyHintDecisionCitationSchema = Schema.Struct({
  kind: Schema.Literal("decision"),
  decisionId: Schema.String,
  postId: Schema.String,
  teamSlug: Schema.String,
  title: Schema.String,
  permalink: Schema.String,
});

export const PostReplyHintCitationSchema = Schema.Union(
  PostReplyHintMemoryCitationSchema,
  PostReplyHintDecisionCitationSchema,
);

export type PostReplyHintCitation = typeof PostReplyHintCitationSchema.Type;

export const PostReplyHintCitationsSchema = Schema.Array(PostReplyHintCitationSchema);
