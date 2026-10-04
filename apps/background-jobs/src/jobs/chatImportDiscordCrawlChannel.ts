import { Effect, Schema } from "effect";
import { runDiscordCrawlChannel } from "#chatImport/discord/crawl/channel";
import { finishDiscordChannel } from "#chatImport/discord/crawl/finish";
import { createJob } from "#lib/jobs/index";

const ChatImportDiscordCrawlChannelPayload = Schema.Struct({
  importId: Schema.String,
  channelId: Schema.String,
  phase: Schema.Literal("messages", "threads"),
  before: Schema.optional(Schema.String),
  threadCursor: Schema.optional(Schema.String),
  restartKey: Schema.optional(Schema.String),
});

export const ChatImportDiscordCrawlChannel = createJob({
  id: "chat-import-discord-crawl-channel",
  payload: ChatImportDiscordCrawlChannelPayload,
  concurrency: 4,
  run: Effect.fn("ChatImportDiscordCrawlChannelJob.run")(function* (cursor) {
    yield* runDiscordCrawlChannel(cursor);
  }),
  onFinalFailure: Effect.fn("ChatImportDiscordCrawlChannelJob.onFinalFailure")(function* ({
    importId,
    channelId,
    phase,
  }: typeof ChatImportDiscordCrawlChannelPayload.Type) {
    yield* Effect.annotateCurrentSpan({
      "chat_import.id": importId,
      "chat_import.discord.channel_id": channelId,
      "chat_import.discord.phase": phase,
      "chat_import.discord.channel_failed": true,
    });
    yield* Effect.logWarning("Discord channel crawl exhausted its attempts; skipping the rest", {
      importId,
      channelId,
      phase,
    });
    yield* finishDiscordChannel({ importId, channelId, failed: true });
  }),
});
