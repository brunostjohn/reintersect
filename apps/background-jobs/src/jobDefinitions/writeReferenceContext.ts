import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const WRITE_REFERENCE_CONTEXT_JOB = "write-reference-context";
export const WRITE_REFERENCE_CONTEXT_CONCURRENCY = 4;
export const WriteReferenceContextPayload = Schema.Struct({
  postId: Schema.NullOr(Schema.String),
  commentId: Schema.NullOr(Schema.String),
  externalRef: Schema.String,
});

export const WriteReferenceContextDefinition = defineJob({
  id: WRITE_REFERENCE_CONTEXT_JOB,
  payload: WriteReferenceContextPayload,
  concurrency: WRITE_REFERENCE_CONTEXT_CONCURRENCY,
});
