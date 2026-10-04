import type { ArchiveOpener } from "#chatImport/discord/extras/types";
import type { EmojiEntry } from "#chatImport/images/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { Effect, Either, Option, pipe, Record } from "effect";
import { loadDiscordImage } from "#chatImport/discord/extras/image";
import { discordManifestEmoji } from "#chatImport/discord/extras/manifest";
import { openArchiveMediaPart } from "#chatImport/discord/files/archiveMedia";
import { importEmojiEntries } from "#chatImport/images/emoji";

interface DownloadDiscordEmojiOptions {
  readonly importId: string;
  readonly entry: EmojiEntry;
  readonly openArchive: ArchiveOpener;
}

const downloadDiscordEmoji = Effect.fn("chatImport.discord.downloadEmoji")(
  function* ({ entry, openArchive }: DownloadDiscordEmojiOptions) {
    const image = yield* loadDiscordImage({
      url: entry.url,
      maxBytes: CUSTOM_EMOJI_MAX_BYTES,
      openArchive,
    });

    return Either.right(image);
  },
  (effect, { importId, entry }) =>
    effect.pipe(
      Effect.catchTag("DiscordImageUnavailableError", ({ reason }) =>
        Effect.logWarning("Skipped a Discord custom emoji", {
          importId,
          discordName: entry.sourceName,
          reason,
        }).pipe(Effect.as(Either.left(reason))),
      ),
    ),
);

export const importDiscordEmoji = Effect.fn("chatImport.discord.importEmoji")(function* (
  imported: ChatImportRow,
) {
  const db = yield* PrismaService;

  const secrets = yield* db.chatImportPrivate.findUnique({
    where: { importId: imported.id },
    select: { emojiManifest: true },
  });
  const manifest = pipe(
    Option.fromNullable(secrets?.emojiManifest),
    Option.getOrElse(() => Record.empty<string, string>()),
    discordManifestEmoji,
  );
  const openArchive = yield* Effect.cachedFunction(openArchiveMediaPart);

  yield* importEmojiEntries({
    imported,
    ...manifest,
    download: (entry) => downloadDiscordEmoji({ importId: imported.id, entry, openArchive }),
  });
}, Effect.scoped);
