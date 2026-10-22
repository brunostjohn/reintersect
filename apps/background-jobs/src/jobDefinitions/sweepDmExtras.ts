import { Schema } from "effect";
import { DM_EXTRAS_SWEEP_JOB } from "#dmExtras/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepDmExtrasDefinition = defineJob({
  id: DM_EXTRAS_SWEEP_JOB,
  payload: Schema.Struct({}),
  concurrency: 1,
});
