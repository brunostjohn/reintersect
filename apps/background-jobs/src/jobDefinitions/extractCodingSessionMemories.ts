import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const ExtractCodingSessionMemoriesDefinition = defineJob({
  id: "extract-coding-session-memories",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ organizationId: Schema.String, sessionId: Schema.String }),
  concurrency: 4,
});
