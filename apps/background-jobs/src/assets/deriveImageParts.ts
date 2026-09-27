import type { DerivableUpload } from "#assets/types";
import { Effect, Option } from "effect";
import { captionImage } from "#assets/caption";
import { EMPTY_PARTS, PENDING_PARTS, storeThumbnail } from "#assets/derivedParts";
import { CAPTION_SOURCE_MAX_BYTES } from "#assets/limits";
import { makeThumbnail, THUMBNAIL_MIME_TYPE } from "#assets/thumbnail";

const CAPTIONABLE_MIME_TYPES: ReadonlyArray<string> = ["image/jpeg", "image/png", "image/webp"];

export const deriveImageParts = Effect.fn("assets.deriveImageParts")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  const thumbnail = yield* makeThumbnail(bytes).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ThumbnailError", () =>
      Effect.logWarning("Could not create an asset thumbnail", { fileUploadId: upload.id }).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
  if (Option.isNone(thumbnail)) return EMPTY_PARTS;

  const key = yield* storeThumbnail(upload, thumbnail.value.bytes);

  const captionSource =
    CAPTIONABLE_MIME_TYPES.includes(upload.mimeType) && bytes.byteLength <= CAPTION_SOURCE_MAX_BYTES
      ? { bytes, mediaType: upload.mimeType }
      : { bytes: thumbnail.value.bytes, mediaType: THUMBNAIL_MIME_TYPE };
  const captioned = yield* captionImage(captionSource).pipe(
    Effect.catchTag("CaptionError", () =>
      Effect.logWarning("Could not caption an asset image", { fileUploadId: upload.id }).pipe(
        Effect.as(Option.some({ caption: "", ocrText: "" })),
      ),
    ),
  );

  const thumbnailKey = Option.some(key);

  return Option.match(captioned, {
    onNone: () => ({ ...PENDING_PARTS, thumbnailKey }),
    onSome: ({ caption, ocrText }) => ({ ...EMPTY_PARTS, caption, ocrText, thumbnailKey }),
  });
});
