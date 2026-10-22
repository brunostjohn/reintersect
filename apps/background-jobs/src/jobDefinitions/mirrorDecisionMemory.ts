import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MirrorDecisionMemoryDefinition = defineJob({
  id: "mirror-decision-memory",
  payload: Schema.Struct({ decisionId: Schema.String, postId: Schema.String }),
  concurrency: 4,
});
