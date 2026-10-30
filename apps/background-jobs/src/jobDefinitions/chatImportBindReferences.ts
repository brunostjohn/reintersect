import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportReferenceSourceSchema = Schema.Literal("circle", "dm");

export const ChatImportBindReferencesPayload = Schema.Struct({
  importId: Schema.String,
  source: ChatImportReferenceSourceSchema,
  cursor: Schema.optional(Schema.String),
});

export const ChatImportBindReferencesDefinition = defineJob({
  id: "chat-import-bind-references",
  payload: ChatImportBindReferencesPayload,
  concurrency: 2,
});
