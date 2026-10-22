import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordTrialStatusInMarketingDefinition = defineJob({
  id: "record-trial-status-in-marketing",
  payload: Schema.Struct({
    subscriptionId: Schema.String,
    userId: Schema.String,
    phase: Schema.Literal("endingSoon", "ended"),
  }),
});
