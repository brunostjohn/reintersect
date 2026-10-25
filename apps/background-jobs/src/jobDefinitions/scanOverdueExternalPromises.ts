import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ScanOverdueExternalPromisesDefinition = defineJob({
  id: "scan-overdue-external-promises",
  payload: Schema.Struct({}),
  concurrency: 1,
});
