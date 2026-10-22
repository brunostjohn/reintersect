import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const SaveCodingCachesDefinition = defineJob({
  id: "save-coding-caches",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    conversationId: Schema.String,
    memberId: Schema.String,
    orgId: Schema.String,
    userId: Schema.String,
  }),
});
