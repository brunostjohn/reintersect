import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS, SHORT_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";

export const ChatImportStructurePayload = Schema.Struct({
  importId: Schema.String,
  step: Schema.Number,
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportStructureDefinition = defineJob({
  id: "chat-import-structure",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  maxStalledCount: SHORT_JOB_STALL_OPTIONS.maxStalledCount,
  payload: ChatImportStructurePayload,
  concurrency: 2,
});
