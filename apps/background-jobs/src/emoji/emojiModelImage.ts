import type { CustomEmoji } from "@reintersect/database";
import {
  EMOJI_IMAGE_WIDTHS,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { knownCdnPrefixes } from "#assets/cdnPrefixes";
import { loadSharp } from "#assets/runtimeCheck";

export class EmojiImageUnavailableError extends Schema.TaggedError<EmojiImageUnavailableError>()(
  "EmojiImageUnavailableError",
  {
    image: Schema.String,
    reason: Schema.Literal("external", "missing", "decode"),
  },
) {}

export type EmojiModelImageMediaType = "image/png" | "image/webp" | "image/jpeg";

export type EmojiModelImageSource = Pick<
  CustomEmoji,
  "image" | "imageAnimated" | "imageTransformedAt"
>;

export const EMOJI_MODEL_IMAGE_WIDTH = Array.lastNonEmpty(EMOJI_IMAGE_WIDTHS);

const EMOJI_MODEL_IMAGE_PIXEL_LIMIT = 50_000_000;

const PASS_THROUGH_MEDIA_TYPES: Readonly<Record<string, EmojiModelImageMediaType>> = {
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

interface StoredEmojiImage {
  readonly key: string;
  readonly mediaType: Option.Option<EmojiModelImageMediaType>;
}

const keyMediaType = (key: string) =>
  pipe(
    key.split(".").slice(1),
    Array.last,
    Option.flatMapNullable((extension) => PASS_THROUGH_MEDIA_TYPES[extension.toLowerCase()]),
  );

const originalEmojiImage = (originalKey: string): StoredEmojiImage => ({
  key: originalKey,
  mediaType: keyMediaType(originalKey),
});

const variantEmojiImage = (originalKey: string): StoredEmojiImage => ({
  key: entityVariantKey({ originalKey, width: EMOJI_MODEL_IMAGE_WIDTH, format: "webp" }),
  mediaType: Option.some("image/webp"),
});

const readStoredEmojiImage = Effect.fn("emoji.readStoredEmojiImage")(function* (
  image: string,
  stored: StoredEmojiImage,
) {
  const s3 = yield* S3Service;

  const bytes = yield* s3.readFile({ bucket: "apollo", key: stored.key }).pipe(
    Effect.catchIf(
      (error) => error.cause._tag === "MissingObjectCause",
      () => Effect.fail(new EmojiImageUnavailableError({ image, reason: "missing" })),
    ),
  );

  return { bytes, mediaType: stored.mediaType };
});

const readVariantOrOriginal = (source: EmojiModelImageSource, originalKey: string) =>
  Option.match(Option.fromNullable(source.imageTransformedAt), {
    onNone: () => readStoredEmojiImage(source.image, originalEmojiImage(originalKey)),
    onSome: () =>
      readStoredEmojiImage(source.image, variantEmojiImage(originalKey)).pipe(
        Effect.catchTag("EmojiImageUnavailableError", () =>
          Effect.annotateCurrentSpan("emoji.image.variant_missing", true).pipe(
            Effect.andThen(readStoredEmojiImage(source.image, originalEmojiImage(originalKey))),
          ),
        ),
      ),
  });

const encodeFirstFramePng = Effect.fn("emoji.encodeFirstFramePng")(function* (
  image: string,
  bytes: Uint8Array,
) {
  const sharp = yield* loadSharp;

  const data = yield* Effect.tryPromise({
    try: () =>
      sharp(bytes, { limitInputPixels: EMOJI_MODEL_IMAGE_PIXEL_LIMIT })
        .resize({
          width: EMOJI_MODEL_IMAGE_WIDTH,
          height: EMOJI_MODEL_IMAGE_WIDTH,
          fit: "inside",
          withoutEnlargement: true,
        })
        .png()
        .toBuffer(),
    catch: () => new EmojiImageUnavailableError({ image, reason: "decode" }),
  });

  return { bytes: new Uint8Array(data), mediaType: "image/png" as const };
});

export const readEmojiModelImage = Effect.fn("emoji.readEmojiModelImage")(function* (
  source: EmojiModelImageSource,
) {
  const cdnPrefixes = yield* Effect.orDie(knownCdnPrefixes);

  const originalKey = yield* Option.match(stripKnownCdnPrefixes(source.image, cdnPrefixes), {
    onNone: () =>
      Effect.fail(new EmojiImageUnavailableError({ image: source.image, reason: "external" })),
    onSome: Effect.succeed,
  });
  const stored = yield* readVariantOrOriginal(source, originalKey);
  const passThrough = Option.filter(stored.mediaType, () => source.imageAnimated !== true);

  yield* Effect.annotateCurrentSpan({
    "emoji.image.variant": source.imageTransformedAt !== null,
    "emoji.image.reencoded": Option.isNone(passThrough),
  });

  return yield* Option.match(passThrough, {
    onNone: () => encodeFirstFramePng(source.image, stored.bytes),
    onSome: (mediaType) => Effect.succeed({ bytes: stored.bytes, mediaType }),
  });
});
