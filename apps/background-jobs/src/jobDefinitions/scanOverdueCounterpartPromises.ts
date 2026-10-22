import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ScanOverdueCounterpartPromisesDefinition = defineJob({
  id: "scan-overdue-counterpart-promises",
  payload: Schema.Struct({}),
  concurrency: 1,
});
