import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepActivityDefinition = defineJob({
  id: "sweep-activity",
  payload: Schema.Struct({}),
  concurrency: 1,
});
