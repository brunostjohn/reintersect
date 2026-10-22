import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const EndCallAtCapDefinition = defineJob({
  id: "end-call-at-cap",
  payload: Schema.Struct({
    callId: Schema.String,
    startedAtMs: Schema.Number,
    phase: Schema.Literal("warn", "end"),
  }),
});
