import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const FoldChatImportChannelDefinition = defineJob({
  id: "chat-import-fold",
  payload: Schema.Struct({ importId: Schema.String, channelId: Schema.String }),
  concurrency: 2,
});
