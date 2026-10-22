import { Schema } from "effect";
import { CALL_PROMISES_JOB } from "#dmExtras/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const ExtractCallPromisesDefinition = defineJob({
  id: CALL_PROMISES_JOB,
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
});
