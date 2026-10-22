import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const ListenCallDefinition = defineJob({
  id: "listen-call",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ callId: Schema.String }),
  concurrency: 4,
});
