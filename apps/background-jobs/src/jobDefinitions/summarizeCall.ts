import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SummarizeCallDefinition = defineJob({
  id: "summarize-call",
  payload: Schema.Struct({
    callId: Schema.String,
    mode: Schema.optional(Schema.Literal("refresh")),
  }),
  concurrency: 2,
});
