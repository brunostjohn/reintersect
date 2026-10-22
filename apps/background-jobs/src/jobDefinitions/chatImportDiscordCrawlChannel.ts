import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportDiscordCrawlChannelPayload = Schema.Struct({
  importId: Schema.String,
  channelId: Schema.String,
  phase: Schema.Literal("messages", "threads"),
  before: Schema.optional(Schema.String),
  threadCursor: Schema.optional(Schema.String),
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportDiscordCrawlChannelDefinition = defineJob({
  id: "chat-import-discord-crawl-channel",
  payload: ChatImportDiscordCrawlChannelPayload,
  concurrency: 4,
});
