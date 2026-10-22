import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const GatherPostDecisionDefinition = defineJob({
  id: "gather-post-decision",
  payload: Schema.Struct({
    decisionRunId: Schema.String,
    anchorReplyId: Schema.NullOr(Schema.String),
  }),
});
