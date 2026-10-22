import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const FinalizeCallDefinition = defineJob({
  id: "finalize-call",
  payload: Schema.Struct({ callId: Schema.String, attempt: Schema.Number }),
});
