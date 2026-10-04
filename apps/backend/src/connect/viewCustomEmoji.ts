import { PrismaService } from "@reintersect/database";
import {
  cdnPrefixesForStage,
  EMOJI_IMAGE_WIDTHS,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Config, DateTime, Effect, Option, pipe, Record } from "effect";
import { DbError } from "#errors/index";

export interface LoadViewCustomEmojiOptions {
  readonly orgId: string;
  readonly emojiIds: ReadonlyArray<string>;
}

export const loadViewCustomEmoji = Effect.fn("connect.view.customEmoji")(function* ({
  orgId,
  emojiIds,
}: LoadViewCustomEmojiOptions) {
  const db = yield* PrismaService;
  const { getFile } = yield* S3Service;

  if (!Array.isNonEmptyReadonlyArray(emojiIds)) return {};

  const appStage = yield* Config.string("APP_STAGE").pipe(
    Config.withDefault("development"),
    Effect.orDie,
  );

  const rows = yield* db.customEmoji
    .findMany({
      where: { id: { in: Array.dedupe(emojiIds) }, organizationId: orgId },
      select: { id: true, name: true, image: true, imageTransformedAt: true, deletedAt: true },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the custom emoji" })));

  const emojiSrcset = (image: string) =>
    Option.match(stripKnownCdnPrefixes(image, cdnPrefixesForStage(appStage)), {
      onNone: () => Effect.succeed(""),
      onSome: (originalKey) =>
        Effect.forEach(EMOJI_IMAGE_WIDTHS, (width) =>
          Effect.map(
            getFile({
              key: entityVariantKey({ originalKey, width, format: "webp" }),
              cdn: "apollo",
            }),
            (url) => `${url} ${width}w`,
          ),
        ).pipe(Effect.map(Array.join(", "))),
    });

  const entries = yield* Effect.forEach(rows, (row) =>
    Effect.all({
      src: getFile({ key: row.image, cdn: "apollo" }),
      srcset: pipe(
        Option.fromNullable(row.imageTransformedAt),
        Option.match({ onNone: () => Effect.succeed(""), onSome: () => emojiSrcset(row.image) }),
      ),
    }).pipe(
      Effect.map(({ src, srcset }) =>
        Option.some([
          row.id,
          {
            name: row.name,
            src,
            srcset,
            deletedAt: Option.getOrNull(
              Option.map(Option.fromNullable(row.deletedAt), DateTime.unsafeMake),
            ),
          },
        ] as const),
      ),
      Effect.catchTag("S3Error", (error) =>
        Effect.logWarning("Could not resolve a shared custom emoji", error).pipe(
          Effect.as(Option.none()),
        ),
      ),
    ),
  );

  return Record.fromEntries(Array.getSomes(entries));
});
