import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ChatImportDiscordHistoryPayload = Schema.Struct({
  importId: Schema.String,
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportDiscordHistoryDefinition = defineJob({
  id: "chat-import-discord-history",
  payload: ChatImportDiscordHistoryPayload,
  concurrency: 2,
});
