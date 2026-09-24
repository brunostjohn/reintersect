import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { openMemoryClarification } from "#memory/initiations/clarification";

export const MemoryClarification = createJob({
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
  run: Effect.fn("jobs.memoryClarification")(function* (payload) {
    yield* openMemoryClarification(payload);
  }),
});
