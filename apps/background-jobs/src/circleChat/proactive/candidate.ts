import { Schema } from "effect";

export const ProactiveCandidateSchema = Schema.Union(
  Schema.TaggedStruct("stuck", { postId: Schema.String }),
  Schema.TaggedStruct("unanswered", { postId: Schema.String, messageId: Schema.String }),
);

export type ProactiveCandidate = typeof ProactiveCandidateSchema.Type;
