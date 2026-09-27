import type { DerivableUpload, DerivedParts } from "#assets/types";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { THUMBNAIL_MIME_TYPE } from "#assets/thumbnail";

export const EMPTY_PARTS: DerivedParts = {
  caption: "",
  extractedText: "",
  ocrText: "",
  settled: true,
  thumbnailKey: Option.none(),
  parts: [],
  pageCount: Option.none(),
};

export const PENDING_PARTS: DerivedParts = { ...EMPTY_PARTS, settled: false };

export const assetThumbnailKey = (upload: Pick<DerivableUpload, "id" | "member">) =>
  `${upload.member.organizationId}/thumbs/${upload.id}.jpg`;

export const storeThumbnail = Effect.fn("assets.storeThumbnail")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  const s3 = yield* S3Service;

  const key = assetThumbnailKey(upload);
  yield* s3.uploadFile({
    bucket: "aphrodite",
    contentLength: bytes.byteLength,
    contentType: THUMBNAIL_MIME_TYPE,
    file: bytes,
    key,
  });

  return key;
});
