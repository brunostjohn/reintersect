import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportFinalizePayload = Schema.Struct({
  importId: Schema.String,
  reason: Schema.Literal("completed", "cancelled", "idle"),
});

export const ChatImportFinalizeDefinition = defineJob({
  id: "chat-import-finalize",
  payload: ChatImportFinalizePayload,
});
