import type { ImportWindow } from "@reintersect/chat-import";
import type {
  ArchiveImportContext,
  DiscordExportPartSource,
} from "#chatImport/discord/archive/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { readDceArchive } from "@reintersect/discord-export";
import { Array, Effect, HashMap, Option, Order, pipe } from "effect";
import { importArchiveChannel } from "#chatImport/discord/archive/channel";
import { DISCORD_EXPORT_ENTRY_MAX_BYTES } from "#chatImport/discord/archive/constants";
import { loadArchiveConvertContext } from "#chatImport/discord/archive/context";
import {
  archiveAssets,
  compositeArchive,
  openDiscordExportPart,
} from "#chatImport/discord/archive/open";
import { placedDiscordChannels } from "#chatImport/discord/crawl/context";

const BY_CHANNEL_ID = Order.mapInput(
  Order.string,
  ({ sourceChannelId }: { readonly sourceChannelId: string }) => sourceChannelId,
);

interface ImportArchiveHistoryOptions {
  readonly imported: ChatImportRow;
  readonly parts: ReadonlyArray<DiscordExportPartSource>;
  readonly cursor: Option.Option<string>;
  readonly window: ImportWindow;
}

export const importArchiveHistory = Effect.fn("chatImport.discord.importArchiveHistory")(
  function* ({ imported, parts, cursor, window }: ImportArchiveHistoryOptions) {
    const db = yield* PrismaService;

    const importId = imported.id;
    const opened = yield* Effect.forEach(parts, openDiscordExportPart);
    const archive = compositeArchive(opened);
    const scan = yield* readDceArchive({ archive, maxEntryBytes: DISCORD_EXPORT_ENTRY_MAX_BYTES });
    const { convert, authorIds } = yield* loadArchiveConvertContext({
      imported,
      roles: scan.roles,
    });
    const placed = Array.sort(yield* placedDiscordChannels(importId), BY_CHANNEL_ID);
    const remaining = Array.dropWhile(placed, ({ sourceChannelId }) =>
      Option.exists(cursor, (done) => Order.lessThanOrEqualTo(Order.string)(sourceChannelId, done)),
    );
    const sources = HashMap.fromIterable(
      Array.map(scan.channels, (channel) => [channel.snapshot.sourceChannelId, channel] as const),
    );
    const context: ArchiveImportContext = {
      importId,
      organizationId: imported.organizationId,
      archive,
      assets: archiveAssets(archive),
      convert,
      authorIds,
      window,
    };

    yield* db.chatImport.update({
      where: { id: importId },
      data: {
        historyChannelsTotal: placed.length,
        historyChannelsDone: placed.length - remaining.length,
      },
    });
    yield* Effect.annotateCurrentSpan({
      "chat_import.id": importId,
      "chat_import.discord.archive_parts": parts.length,
      "chat_import.discord.archive_channels": placed.length,
      "chat_import.discord.archive_channels_remaining": remaining.length,
    });
    yield* Effect.forEach(
      remaining,
      (channel) =>
        pipe(
          HashMap.get(sources, channel.sourceChannelId),
          Option.match({
            onNone: () => Effect.void,
            onSome: (source) => importArchiveChannel({ context, channel, source }),
          }),
          Effect.zipRight(
            db.chatImportExportPart.updateMany({
              where: { importId, status: "importing" },
              data: { channelCursor: channel.sourceChannelId },
            }),
          ),
          Effect.zipRight(
            db.chatImport.update({
              where: { id: importId },
              data: { historyChannelsDone: { increment: 1 } },
            }),
          ),
          Effect.annotateLogs({ sourceChannelId: channel.sourceChannelId }),
        ),
      { discard: true },
    );
  },
);
