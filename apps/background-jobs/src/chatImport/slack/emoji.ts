import type { SlackApiError } from "@reintersect/effect/errors";
import type { SlackToken } from "@reintersect/effect/services";
import type { EmojiDownloadSkipReason, EmojiEntry } from "#chatImport/images/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { CUSTOM_EMOJI_MAX_BYTES } from "@reintersect/effect/imageVariants";
import { Slack } from "@reintersect/effect/services";
import { resolveSlackEmojiManifest } from "@reintersect/slack-export";
import { Array, Effect, Either, Match, type Record } from "effect";
import { importEmojiEntries } from "#chatImport/images/emoji";

export const slackManifestEmoji = (manifest: Record.ReadonlyRecord<string, string>) => {
  const { emoji, skipped } = resolveSlackEmojiManifest(manifest);

  return {
    emoji: Array.map(
      emoji,
      ({ slackName, name, url }): EmojiEntry => ({ sourceName: slackName, name, url }),
    ),
    skipped: Array.map(skipped, ({ reason }) => reason),
  };
};

interface StoreEmojiManifestOptions {
  readonly importId: string;
  readonly token: SlackToken;
}

export const storeEmojiManifest = Effect.fn("chatImport.storeEmojiManifest")(function* ({
  importId,
  token,
}: StoreEmojiManifestOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const emojiManifest = yield* slack.listEmoji(token);
  const manifest = slackManifestEmoji(emojiManifest);

  yield* db.chatImportPrivate.upsert({
    where: { importId },
    create: { importId, emojiManifest },
    update: { emojiManifest },
  });
  yield* db.chatImport.update({
    where: { id: importId },
    data: { customEmojiCount: manifest.emoji.length },
  });

  return manifest;
});

const downloadSkipReason = ({ cause }: SlackApiError): EmojiDownloadSkipReason =>
  Match.value(cause).pipe(
    Match.tag("SlackPlatformCause", ({ code }) =>
      Match.value(code).pipe(
        Match.when("file_not_found", () => "notFound" as const),
        Match.when("too_large", () => "tooLarge" as const),
        Match.whenOr("unsupported_type", "forbidden", () => "unsupported" as const),
        Match.orElse(() => "unavailable" as const),
      ),
    ),
    Match.tag("SlackDecodeCause", () => "decode" as const),
    Match.orElse(() => "unavailable" as const),
  );

interface DownloadSlackEmojiOptions {
  readonly importId: string;
  readonly entry: EmojiEntry;
}

const downloadSlackEmoji = Effect.fn("chatImport.downloadEmoji")(function* ({
  importId,
  entry,
}: DownloadSlackEmojiOptions) {
  const slack = yield* Slack;

  const skip = (reason: EmojiDownloadSkipReason) =>
    Effect.logWarning("Skipped a Slack custom emoji", {
      importId,
      slackName: entry.sourceName,
      reason,
    }).pipe(Effect.as(Either.left(reason)));

  return yield* slack.downloadImage({ url: entry.url, maxBytes: CUSTOM_EMOJI_MAX_BYTES }).pipe(
    Effect.map(Either.right),
    Effect.catchTags({
      SlackApiError: (error) => skip(downloadSkipReason(error)),
      SlackRateLimitedError: () => skip("unavailable"),
    }),
  );
});

interface ImportCustomEmojiOptions {
  readonly imported: ChatImportRow;
  readonly token: SlackToken;
}

export const importCustomEmoji = Effect.fn("chatImport.importCustomEmoji")(function* ({
  imported,
  token,
}: ImportCustomEmojiOptions) {
  const manifest = yield* storeEmojiManifest({ importId: imported.id, token });

  yield* importEmojiEntries({
    imported,
    ...manifest,
    download: (entry) => downloadSlackEmoji({ importId: imported.id, entry }),
  });
});
