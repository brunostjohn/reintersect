import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ProcessPollClosuresDefinition = defineJob({
  id: "process-poll-closures",
  payload: Schema.Struct({ pollId: Schema.optional(Schema.String) }),
});
