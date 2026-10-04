import type { DiscordDraftThread, DiscordMessage } from "@reintersect/discord-export";
import type { ArchiveTarget } from "#chatImport/archiveWriter";
import type {
  DiscordCrawlContext,
  DiscordCrawlCursor,
  PlacedDiscordChannel,
} from "#chatImport/discord/crawl/types";
import { prepareDiscordMessages } from "@reintersect/discord-export";
import { Effect } from "effect";
import { writePreparedArchive } from "#chatImport/archiveWriter";
import { CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";
import { keepCrawledFoldBotTimeline } from "#chatImport/discord/foldBots";

const archiveTarget = (
  context: DiscordCrawlContext,
  channel: PlacedDiscordChannel,
): ArchiveTarget => ({
  importId: context.importId,
  organizationId: context.organizationId,
  channel: {
    sourceChannelId: channel.sourceChannelId,
    name: channel.name,
    teamId: channel.teamId,
    pinnedMessageIds: channel.pinnedMessageIds,
    fold: channel.fold,
  },
  authorIds: context.authorIds,
});

interface WriteDiscordMessagesOptions {
  readonly context: DiscordCrawlContext;
  readonly channel: PlacedDiscordChannel;
  readonly thread: DiscordDraftThread | null;
  readonly messages: ReadonlyArray<DiscordMessage>;
}

export const writeDiscordMessages = Effect.fn("chatImport.discord.writeMessages")(function* ({
  context,
  channel,
  thread,
  messages,
}: WriteDiscordMessagesOptions) {
  const kept = yield* Effect.if(channel.fold, {
    onTrue: () =>
      keepCrawledFoldBotTimeline({
        importId: context.importId,
        sourceChannelId: channel.sourceChannelId,
        messages,
      }),
    onFalse: () => Effect.succeed(messages),
  });
  const prepared = yield* prepareDiscordMessages({
    importId: context.importId,
    channel: { sourceChannelId: channel.sourceChannelId, name: channel.name },
    thread,
    messages: kept,
    context: context.convert,
    window: channel.fold ? null : { startMs: context.window.startMs, endMs: context.window.endMs },
    keepBots: channel.fold,
    maxFileBytes: CHAT_IMPORT_FILE_MAX_BYTES,
  });

  return yield* writePreparedArchive(archiveTarget(context, channel), prepared);
});

interface NextCursorOptions {
  readonly phase: DiscordCrawlCursor["phase"];
  readonly before?: string;
  readonly threadCursor?: string;
}

export const nextCursor = (
  { importId, channelId, restartKey }: DiscordCrawlCursor,
  { phase, before, threadCursor }: NextCursorOptions,
): DiscordCrawlCursor => ({
  importId,
  channelId,
  phase,
  ...(before === undefined ? {} : { before }),
  ...(threadCursor === undefined ? {} : { threadCursor }),
  ...(restartKey === undefined ? {} : { restartKey }),
});
