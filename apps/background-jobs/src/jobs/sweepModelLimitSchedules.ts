import { Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { sweepLimitSchedules } from "#modelWarmup/sweep";

export const SweepModelLimitSchedules = createJob({
  id: "sweep-model-limit-schedules",
  payload: Schema.Struct({
    forceDue: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
  run: sweepLimitSchedules,
});
