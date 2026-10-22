import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const RunBackfillDefinition = defineJob({
  id: "run-backfill",
  payload: Schema.Struct({ runId: Schema.String }),
  concurrency: 10,
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
});
