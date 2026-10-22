import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ExtractPostDecisionDefinition = defineJob({
  id: "extract-post-decision",
  payload: Schema.Struct({ decisionRunId: Schema.String }),
});
