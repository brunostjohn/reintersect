import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const WatchCodingCommandDefinition = defineJob({
  id: "watch-coding-command",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ commandId: Schema.String }),
});
