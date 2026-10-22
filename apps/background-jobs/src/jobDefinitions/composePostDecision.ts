import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ComposePostDecisionDefinition = defineJob({
  id: "compose-post-decision",
  payload: Schema.Struct({ decisionRunId: Schema.String }),
});
