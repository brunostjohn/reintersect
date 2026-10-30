import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportHistoryPromisesPayload = Schema.Struct({
  importId: Schema.String,
  cursor: Schema.optional(Schema.String),
});

export const ChatImportHistoryPromisesDefinition = defineJob({
  id: "chat-import-history-promises",
  payload: ChatImportHistoryPromisesPayload,
  concurrency: 2,
});
