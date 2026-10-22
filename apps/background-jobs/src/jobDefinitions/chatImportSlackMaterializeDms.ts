import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportSlackMaterializeDmsDefinition = defineJob({
  id: "chat-import-materialize-dms",
  payload: Schema.Struct({
    importId: Schema.String,
    sourceUserId: Schema.optional(Schema.String),
  }),
  concurrency: 2,
});
