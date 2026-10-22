import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const JOB_ID = "poll-granola-notes";

export const PollGranolaNotesDefinition = defineJob({
  id: JOB_ID,
  payload: Schema.Struct({}),
});
