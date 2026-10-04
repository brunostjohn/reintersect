import type { DceArchiveChannel } from "@reintersect/discord-export";
import type { ArchiveTarget } from "#chatImport/archiveWriter";
import type { ArchiveImportContext, ArchiveMessageUnit } from "#chatImport/discord/archive/types";
import type { PlacedDiscordChannel } from "#chatImport/discord/crawl/types";
import { prepareDiscordMessages, readDceChannel } from "@reintersect/discord-export";
import { Array, Effect, Number } from "effect";
import { writePreparedArchive } from "#chatImport/archiveWriter";
import { CHAT_IMPORT_FILE_MAX_BYTES } from "#chatImport/constants";
import { DISCORD_EXPORT_ENTRY_MAX_BYTES } from "#chatImport/discord/archive/constants";
import { resolveArchiveFile } from "#chatImport/discord/archive/open";
import { keepUnitsFoldBotTimeline } from "#chatImport/discord/foldBots";

interface ImportArchiveChannelOptions {
  readonly context: ArchiveImportContext;
  readonly channel: PlacedDiscordChannel;
  readonly source: DceArchiveChannel;
}

export const importArchiveChannel = Effect.fn("chatImport.discord.importArchiveChannel")(
  function* ({ context, channel, source }: ImportArchiveChannelOptions) {
    const read = yield* readDceChannel({
      archive: context.archive,
      channel: source,
      maxEntryBytes: DISCORD_EXPORT_ENTRY_MAX_BYTES,
    });

    const target: ArchiveTarget = {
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
    };
    const channelUnits: ReadonlyArray<ArchiveMessageUnit> = [
      { thread: null, messages: read.messages },
      ...read.threads,
    ];
    const units = channel.fold ? keepUnitsFoldBotTimeline(channelUnits) : channelUnits;
    const written = yield* Effect.forEach(units, ({ thread, messages }) =>
      prepareDiscordMessages({
        importId: context.importId,
        channel: { sourceChannelId: channel.sourceChannelId, name: channel.name },
        thread,
        messages,
        context: context.convert,
        window: channel.fold
          ? null
          : { startMs: context.window.startMs, endMs: context.window.endMs },
        keepBots: channel.fold,
        maxFileBytes: CHAT_IMPORT_FILE_MAX_BYTES,
      }).pipe(
        Effect.flatMap((prepared) =>
          writePreparedArchive(target, {
            ...prepared,
            files: Array.map(prepared.files, (file) => resolveArchiveFile(context.assets, file)),
          }),
        ),
      ),
    );

    yield* Effect.annotateCurrentSpan({
      "chat_import.discord.archive_threads": read.threads.length,
      "chat_import.discord.archive_written": Number.sumAll(written),
      "chat_import.discord.archive_invalid": read.invalidCount,
    });
  },
);
