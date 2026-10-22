import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportStructurePayload = Schema.Struct({
  importId: Schema.String,
  step: Schema.Number,
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportStructureDefinition = defineJob({
  id: "chat-import-structure",
  payload: ChatImportStructurePayload,
  concurrency: 2,
});
