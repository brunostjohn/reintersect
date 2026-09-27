import type { DerivableUpload } from "#assets/derivedParts";
import { PrismaService } from "@reintersect/database";
import { attachmentVariantKey, modelInputWidth } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { assetThumbnailKey, EMPTY_PARTS, PENDING_PARTS } from "#assets/derivedParts";
import { PDF_TEXT_MAX_BYTES, utf8Prefix } from "#assets/pdfText";
import { makeThumbnail, THUMBNAIL_MIME_TYPE } from "#assets/thumbnail";

const SETTLED_TRANSCRIPT_STATUSES: ReadonlyArray<string> = ["Ready", "Failed", "None"];

const TRANSCRIPT_CUE_TAKE = PDF_TEXT_MAX_BYTES / 2 + 1;

const encoder = new TextEncoder();

const videoCaption = (fileName: string) => fileName.replace(/\.[^.]+$/u, "");

const posterRungKey = (upload: DerivableUpload, width: number) =>
  attachmentVariantKey({
    fileUploadId: upload.id,
    format: "jpeg",
    orgId: upload.member.organizationId,
    width: modelInputWidth(width),
  });

const renderPosterThumbnail = Effect.fn("assets.renderVideoPosterThumbnail")(function* (
  upload: DerivableUpload,
) {
  const s3 = yield* S3Service;

  const width = Option.fromNullable(upload.width);
  if (Option.isNone(width)) return Option.none<string>();

  const rung = yield* s3
    .readFile({ bucket: "aphrodite", key: posterRungKey(upload, width.value) })
    .pipe(
      Effect.map(Option.some),
      Effect.catchIf(
        (error) => error.cause._tag === "MissingObjectCause",
        () => Effect.succeed(Option.none<Uint8Array>()),
      ),
    );
  if (Option.isNone(rung)) return Option.none<string>();

  const thumbnail = yield* makeThumbnail(rung.value);
  const key = assetThumbnailKey(upload);
  yield* s3.uploadFile({
    bucket: "aphrodite",
    contentLength: thumbnail.bytes.byteLength,
    contentType: THUMBNAIL_MIME_TYPE,
    file: thumbnail.bytes,
    key,
  });

  return Option.some(key);
});

const videoThumbnail = (upload: DerivableUpload) =>
  Option.match(Option.fromNullable(upload.derivative?.thumbnailKey), {
    onNone: () =>
      renderPosterThumbnail(upload).pipe(
        Effect.map(Option.map(Option.some)),
        Effect.catchTags({
          AssetRuntimeUnavailableError: ({ module }) =>
            Effect.logWarning("Asset runtime is unavailable, derivation will run again later", {
              fileUploadId: upload.id,
              module,
            }).pipe(Effect.as(Option.none<Option.Option<string>>())),
          ThumbnailError: () =>
            Effect.logWarning("Could not create a video poster thumbnail", {
              fileUploadId: upload.id,
            }).pipe(Effect.as(Option.some(Option.none<string>()))),
        }),
      ),
    onSome: (key) => Effect.succeed(Option.some(Option.some(key))),
  });

export const deriveVideoParts = Effect.fn("assets.deriveVideoParts")(function* (
  upload: DerivableUpload,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const videoAsset = yield* db.videoAsset.findUnique({
    select: {
      cues: { orderBy: { seq: "asc" }, select: { text: true }, take: TRANSCRIPT_CUE_TAKE },
      status: true,
      transcriptStatus: true,
    },
    where: { fileUploadId: upload.id },
  });
  if (videoAsset === null) {
    return upload.bucket === s3.agentAttachmentsBucket ? PENDING_PARTS : EMPTY_PARTS;
  }

  yield* Effect.annotateCurrentSpan({
    "video.status": videoAsset.status,
    "video.transcript_status": videoAsset.transcriptStatus,
  });

  const caption = videoCaption(upload.fileName);
  if (videoAsset.status === "Errored") return { ...EMPTY_PARTS, caption };
  if (videoAsset.status !== "Ready") return { ...PENDING_PARTS, caption };

  const thumbnail = yield* videoThumbnail(upload);
  if (Option.isNone(thumbnail)) return PENDING_PARTS;

  const transcript = Array.map(videoAsset.cues, ({ text }) => text).join(" ");

  return {
    ...EMPTY_PARTS,
    caption,
    extractedText: utf8Prefix(encoder.encode(transcript), PDF_TEXT_MAX_BYTES),
    settled: SETTLED_TRANSCRIPT_STATUSES.includes(videoAsset.transcriptStatus),
    thumbnailKey: thumbnail.value,
  };
});
