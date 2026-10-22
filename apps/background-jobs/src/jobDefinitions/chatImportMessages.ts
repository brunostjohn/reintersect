import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportMessagesDefinition = defineJob({
  id: "chat-import-messages",
  payload: Schema.Struct({ partId: Schema.String }),
  concurrency: 1,
});
