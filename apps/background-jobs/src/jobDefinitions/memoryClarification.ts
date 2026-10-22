import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MemoryClarificationDefinition = defineJob({
  id: "memory-clarification",
  payload: Schema.Struct({
    candidateMemberIds: Schema.Array(Schema.String),
    newHolderMemberId: Schema.String,
    postId: Schema.String,
    question: Schema.String,
    role: Schema.String,
    roleSlug: Schema.String,
  }),
  concurrency: 2,
});
