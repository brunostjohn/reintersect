import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const JOB_ID = "extract-call-memories";

export const ExtractCallMemoriesDefinition = defineJob({
  id: JOB_ID,
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
  concurrency: 2,
});
