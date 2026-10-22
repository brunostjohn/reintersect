import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const SeedChatImportMemoryDefinition = defineJob({
  id: "seed-chat-import-memory",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({
    importId: Schema.String,
    startedAtMs: Schema.optional(Schema.Number),
  }),
  concurrency: 2,
});
