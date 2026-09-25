import type { EmojiModelImageSource } from "#emoji/emojiModelImage";
import { describe, expect, it } from "@effect/vitest";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { cdnPrefixesForStage } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import sharp from "sharp";
import { readEmojiModelImage } from "#emoji/emojiModelImage";

const ORIGINAL_KEY = "customEmoji/emoji-1/abc.png";

const VARIANT_KEY = `${ORIGINAL_KEY}__v/w128.webp`;

const STILL_BYTES = new Uint8Array([1, 2, 3]);

const UNSTAMPED: EmojiModelImageSource = {
  image: ORIGINAL_KEY,
  imageAnimated: null,
  imageTransformedAt: null,
};

const STAMPED: EmojiModelImageSource = {
  image: ORIGINAL_KEY,
  imageAnimated: false,
  imageTransformedAt: new Date(0),
};

const encodeRaw = (format: "gif" | "webp") =>
  Effect.promise(() =>
    sharp(Buffer.alloc(256 * 256 * 4, 120), { raw: { width: 256, height: 256, channels: 4 } })
      .toFormat(format)
      .toBuffer(),
  ).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const readMetadata = (bytes: Uint8Array) => Effect.promise(() => sharp(bytes).metadata());

const s3Layer = (objects: Readonly<Record<string, Uint8Array>>) => {
  const reads: Array<string> = [];
  const layer = Layer.effect(
    S3Service,
    Effect.map(S3Service, (s3) =>
      S3Service.make({
        ...s3,
        readFile: ({ key }) =>
          Effect.sync(() => reads.push(key)).pipe(
            Effect.andThen(() => {
              const bytes = objects[key];

              return bytes === undefined
                ? Effect.fail(
                    new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }),
                  )
                : Effect.succeed(bytes);
            }),
          ),
      }),
    ),
  ).pipe(Layer.provide(S3TestLayer));

  return { layer, reads };
};

describe("readEmojiModelImage", () => {
  it.effect("reads the largest webp variant of a transformed emoji", () => {
    const s3 = s3Layer({ [VARIANT_KEY]: STILL_BYTES });

    return Effect.gen(function* () {
      const result = yield* readEmojiModelImage(STAMPED);

      expect(result).toStrictEqual({ bytes: STILL_BYTES, mediaType: "image/webp" });
      expect(s3.reads).toStrictEqual([VARIANT_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("reads the original of an untransformed emoji behind a known cdn prefix", () => {
    const s3 = s3Layer({ [ORIGINAL_KEY]: STILL_BYTES });

    return Effect.gen(function* () {
      const result = yield* readEmojiModelImage({
        ...UNSTAMPED,
        image: `${cdnPrefixesForStage("development")[0]}${ORIGINAL_KEY}`,
      });

      expect(result).toStrictEqual({ bytes: STILL_BYTES, mediaType: "image/png" });
      expect(s3.reads).toStrictEqual([ORIGINAL_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("fails without reading when the image is hosted externally", () => {
    const s3 = s3Layer({});

    return Effect.gen(function* () {
      const error = yield* Effect.flip(
        readEmojiModelImage({ ...STAMPED, image: "https://images.example.test/emoji.png" }),
      );

      expect(error).toMatchObject({ _tag: "EmojiImageUnavailableError", reason: "external" });
      expect(s3.reads).toStrictEqual([]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("falls back to the original when the variant is gone", () => {
    const s3 = s3Layer({ [ORIGINAL_KEY]: STILL_BYTES });

    return Effect.gen(function* () {
      const result = yield* readEmojiModelImage(STAMPED);

      expect(result).toStrictEqual({ bytes: STILL_BYTES, mediaType: "image/png" });
      expect(s3.reads).toStrictEqual([VARIANT_KEY, ORIGINAL_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("fails as missing when the variant and the original are both gone", () => {
    const s3 = s3Layer({});

    return Effect.gen(function* () {
      const error = yield* Effect.flip(readEmojiModelImage(STAMPED));

      expect(error).toMatchObject({ _tag: "EmojiImageUnavailableError", reason: "missing" });
      expect(s3.reads).toStrictEqual([VARIANT_KEY, ORIGINAL_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("re-encodes an animated variant to a single-frame png", () =>
    Effect.gen(function* () {
      const webp = yield* encodeRaw("webp");
      const s3 = s3Layer({ [VARIANT_KEY]: webp });

      const result = yield* readEmojiModelImage({ ...STAMPED, imageAnimated: true }).pipe(
        Effect.provide(s3.layer),
      );
      const metadata = yield* readMetadata(result.bytes);

      expect(result.mediaType).toBe("image/png");
      expect(metadata).toMatchObject({ format: "png", width: 128 });
    }),
  );

  it.effect("re-encodes an untransformed gif original to png", () =>
    Effect.gen(function* () {
      const gifKey = "customEmoji/emoji-1/abc.gif";
      const gif = yield* encodeRaw("gif");
      const s3 = s3Layer({ [gifKey]: gif });

      const result = yield* readEmojiModelImage({ ...UNSTAMPED, image: gifKey }).pipe(
        Effect.provide(s3.layer),
      );
      const metadata = yield* readMetadata(result.bytes);

      expect(s3.reads).toStrictEqual([gifKey]);
      expect(result.mediaType).toBe("image/png");
      expect(metadata).toMatchObject({ format: "png", width: 128 });
    }),
  );

  it.effect("fails as undecodable when a re-encode cannot read the bytes", () => {
    const s3 = s3Layer({ [VARIANT_KEY]: STILL_BYTES });

    return Effect.gen(function* () {
      const error = yield* Effect.flip(readEmojiModelImage({ ...STAMPED, imageAnimated: true }));

      expect(error).toMatchObject({ _tag: "EmojiImageUnavailableError", reason: "decode" });
    }).pipe(Effect.provide(s3.layer));
  });
});
