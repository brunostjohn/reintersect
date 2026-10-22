import { Effect } from "effect";
import { runDiscordCrawlChannel } from "#chatImport/discord/crawl/channel";
import { finishDiscordChannel } from "#chatImport/discord/crawl/finish";
import {
  ChatImportDiscordCrawlChannelDefinition,
  type ChatImportDiscordCrawlChannelPayload,
} from "#jobDefinitions/chatImportDiscordCrawlChannel";
import { implementJob } from "#lib/jobs/index";

export const ChatImportDiscordCrawlChannel = implementJob(ChatImportDiscordCrawlChannelDefinition, {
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
