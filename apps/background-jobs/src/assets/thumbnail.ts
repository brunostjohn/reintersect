import { Effect, Schema } from "effect";
import { loadSharp } from "#assets/runtimeCheck";

export const THUMBNAIL_MAX_EDGE = 1024;

export const THUMBNAIL_MIME_TYPE = "image/jpeg";

const THUMBNAIL_JPEG_QUALITY = 80;

export class ThumbnailError extends Schema.TaggedError<ThumbnailError>()("ThumbnailError", {
  message: Schema.String,
}) {}

export const makeThumbnail = Effect.fn("assets.makeThumbnail")(function* (bytes: Uint8Array) {
  const sharp = yield* loadSharp;

  yield* Effect.annotateCurrentSpan({ "asset.bytes": bytes.byteLength });
  const { data, info } = yield* Effect.tryPromise({
    try: () =>
      sharp(bytes)
        .rotate()
        .resize({
          width: THUMBNAIL_MAX_EDGE,
          height: THUMBNAIL_MAX_EDGE,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: THUMBNAIL_JPEG_QUALITY })
        .toBuffer({ resolveWithObject: true }),
    catch: () => new ThumbnailError({ message: "Could not create an image thumbnail" }),
  });

  yield* Effect.annotateCurrentSpan({
    "asset.thumbnail.width": info.width,
    "asset.thumbnail.height": info.height,
    "asset.thumbnail.bytes": info.size,
  });

  return { bytes: new Uint8Array(data), width: info.width, height: info.height };
});
