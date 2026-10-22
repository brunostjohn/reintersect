import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportScopeEmojiDefinition = defineJob({
  id: "chat-import-scope-emoji",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});
