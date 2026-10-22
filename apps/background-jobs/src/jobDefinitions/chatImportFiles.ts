import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportFilesDefinition = defineJob({
  id: "chat-import-files",
  payload: Schema.Struct({ importId: Schema.String, seq: Schema.Int }),
  concurrency: 2,
});
