import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepModelLimitSchedulesDefinition = defineJob({
  id: "sweep-model-limit-schedules",
  payload: Schema.Struct({
    forceDue: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
});
