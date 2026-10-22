import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const BackupHarnessSessionDefinition = defineJob({
  id: "backup-harness-session",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ conversationId: Schema.String }),
});
