import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const IndexChatArchiveDefinition = defineJob({
  id: "index-chat-archive",
  payload: Schema.Struct({
    importId: Schema.String,
    afterCreatedAt: Schema.optional(Schema.String),
    afterId: Schema.optional(Schema.String),
    restartKey: Schema.optional(Schema.String),
  }),
  concurrency: 1,
});
