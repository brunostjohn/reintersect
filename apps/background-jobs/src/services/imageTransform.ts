import type { RenderVariantOptions } from "@reintersect/effect/services";
import {
  ImageEncodeCause,
  ImageProbeCause,
  ImageRuntimeUnavailableCause,
  ImageTransformError,
  UnsupportedImageCause,
} from "@reintersect/effect/errors";
import { ImageTransform } from "@reintersect/effect/services";
import { encode } from "blurhash";
import { Effect, Layer, Match, Option } from "effect";
import { loadSharp } from "#assets/runtimeCheck";

const IMAGE_TRANSFORM_MAX_PIXELS = 50_000_000;

const AVIF_QUALITY = 50;
const AVIF_EFFORT = 3;
const WEBP_QUALITY = 78;
const JPEG_QUALITY = 80;
const JPEG_FLATTEN_BACKGROUND = "#ffffff";

const BLURHASH_SAMPLE_SIZE = 32;
const BLURHASH_COMPONENTS_X = 4;
const BLURHASH_COMPONENTS_Y = 3;

const UNKNOWN_IMAGE_FORMAT = "unknown";
const MISSING_DIMENSIONS_MESSAGE = "Image metadata is missing pixel dimensions";

const acquireSharp = loadSharp.pipe(
  Effect.tap((sharp) => Effect.sync(() => sharp.cache(false))),
  Effect.catchTag("AssetRuntimeUnavailableError", () =>
    Effect.fail(
      new ImageTransformError({ cause: new ImageRuntimeUnavailableCause({ module: "sharp" }) }),
    ),
  ),
);

const probeFailure = (error: unknown) =>
  new ImageTransformError({
    cause: new ImageProbeCause({ originalError: Option.fromNullable(error) }),
  });

const encodeFailure = (error: unknown) =>
  new ImageTransformError({
    cause: new ImageEncodeCause({ originalError: Option.fromNullable(error) }),
  });

export const SharpImageTransformLive = Layer.succeed(ImageTransform, {
  probe: Effect.fn("imageTransform.probe")(function* (data: Uint8Array) {
    const sharp = yield* acquireSharp;

    const metadata = yield* Effect.tryPromise({
      try: () =>
        sharp(data, { animated: true, limitInputPixels: IMAGE_TRANSFORM_MAX_PIXELS }).metadata(),
      catch: probeFailure,
    });

    const pages = metadata.pages ?? 1;
    const animated = pages > 1;
    const { width, height: orientedHeight } = metadata.autoOrient;
    const height = animated ? (metadata.pageHeight ?? metadata.height) : orientedHeight;

    if (!(width && height)) {
      return yield* new ImageTransformError({
        cause: new UnsupportedImageCause({ message: MISSING_DIMENSIONS_MESSAGE }),
      });
    }

    return {
      width,
      height,
      format: metadata.format ?? UNKNOWN_IMAGE_FORMAT,
      animated,
      pages,
    };
  }),
  renderVariant: Effect.fn("imageTransform.renderVariant")(function* ({
    source,
    width,
    format,
    animated,
  }: RenderVariantOptions) {
    const sharp = yield* acquireSharp;

    const { data, info } = yield* Effect.tryPromise({
      try: () => {
        const resized = sharp(source, {
          animated: animated && format === "webp",
          limitInputPixels: IMAGE_TRANSFORM_MAX_PIXELS,
        })
          .autoOrient()
          .resize({ width, withoutEnlargement: false });
        const encoded = Match.value(format).pipe(
          Match.when("avif", () => resized.avif({ quality: AVIF_QUALITY, effort: AVIF_EFFORT })),
          Match.when("webp", () => resized.webp({ quality: WEBP_QUALITY })),
          Match.when("jpeg", () =>
            resized
              .flatten({ background: JPEG_FLATTEN_BACKGROUND })
              .jpeg({ quality: JPEG_QUALITY, mozjpeg: true }),
          ),
          Match.exhaustive,
        );

        return encoded.toBuffer({ resolveWithObject: true });
      },
      catch: encodeFailure,
    });

    return {
      data,
      width: info.width,
      height: info.pageHeight ?? info.height,
      format,
      byteLength: info.size,
      contentType: `image/${format}`,
      animated: (info.pages ?? 1) > 1,
    };
  }),
  encodeBlurhash: Effect.fn("imageTransform.encodeBlurhash")(function* (data: Uint8Array) {
    const sharp = yield* acquireSharp;

    const { data: pixels, info } = yield* Effect.tryPromise({
      try: () =>
        sharp(data, { limitInputPixels: IMAGE_TRANSFORM_MAX_PIXELS })
          .autoOrient()
          .resize({ width: BLURHASH_SAMPLE_SIZE, height: BLURHASH_SAMPLE_SIZE, fit: "inside" })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true }),
      catch: encodeFailure,
    });

    return yield* Effect.try({
      try: () =>
        encode(
          new Uint8ClampedArray(pixels),
          info.width,
          info.height,
          BLURHASH_COMPONENTS_X,
          BLURHASH_COMPONENTS_Y,
        ),
      catch: encodeFailure,
    });
  }),
});
