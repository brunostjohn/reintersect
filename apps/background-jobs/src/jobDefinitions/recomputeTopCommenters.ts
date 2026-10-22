import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecomputeTopCommentersDefinition = defineJob({
  id: "recompute-top-commenters",
  payload: Schema.Struct({
    postId: Schema.String,
  }),
});
