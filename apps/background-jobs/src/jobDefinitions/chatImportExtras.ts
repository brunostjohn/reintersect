import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportExtrasDefinition = defineJob({
  id: "chat-import-extras",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});
