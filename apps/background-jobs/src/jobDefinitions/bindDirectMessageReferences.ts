import { Schema } from "effect";
import { DM_REFERENCES_JOB } from "#dmExtras/referenceJob";
import { defineJob } from "#lib/jobs/defineJob";

export const BindDirectMessageReferencesDefinition = defineJob({
  id: DM_REFERENCES_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  concurrency: 4,
});
