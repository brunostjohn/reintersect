import { Schema } from "effect";
import { CALL_DEBRIEF_JOB_ID } from "#calls/debrief/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const WriteCallDebriefDefinition = defineJob({
  id: CALL_DEBRIEF_JOB_ID,
  payload: Schema.Struct({ callId: Schema.String }),
  concurrency: 2,
});
