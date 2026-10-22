import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const PromoteChatImportThreadsPayload = Schema.Struct({
  importId: Schema.String,
  teamId: Schema.String,
  afterCreatedAt: Schema.optional(Schema.String),
  afterId: Schema.optional(Schema.String),
  restartKey: Schema.optional(Schema.String),
  phase: Schema.optional(Schema.Literal("messages", "threads")),
  threadChannelId: Schema.optional(Schema.String),
  threadId: Schema.optional(Schema.String),
});

export const PromoteChatImportThreadsDefinition = defineJob({
  id: "promote-chat-import-threads",
  payload: PromoteChatImportThreadsPayload,
  concurrency: 2,
});
