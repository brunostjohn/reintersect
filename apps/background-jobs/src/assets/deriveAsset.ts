import type { FileUpload, Prisma } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { S3Service } from "@reintersect/effect/services";
import { Clock, Effect, Match, Option } from "effect";
import { assetEmbeddingText, assetKind, TEXT_ASSET_MAX_BYTES } from "#assets/assetDocument";
import { captionImage } from "#assets/caption";
import { extractPdfText, PDF_TEXT_MAX_BYTES, utf8Prefix } from "#assets/pdfText";
import { readUploadBytes } from "#assets/readUploadBytes";
import { makeThumbnail, THUMBNAIL_MIME_TYPE } from "#assets/thumbnail";

export const DERIVATION_REVISION = 1;

const PENDING_DERIVATION_REVISION = 0;

export const DERIVATION_MAX_BYTES = 50 * 1024 * 1024;

export const CAPTION_SOURCE_MAX_BYTES = 4 * 1024 * 1024;

const CAPTIONABLE_MIME_TYPES: ReadonlyArray<string> = ["image/jpeg", "image/png", "image/webp"];

export type DerivableUpload = Pick<
  FileUpload,
  "bucket" | "fileName" | "fileSize" | "id" | "mimeType" | "objectUrl"
> & {
  readonly derivative: Prisma.FileUploadDerivativeModel | null;
  readonly member: { readonly organizationId: string };
};

interface DerivedParts {
  readonly caption: string;
  readonly extractedText: string;
  readonly ocrText: string;
  readonly settled: boolean;
  readonly thumbnailKey: Option.Option<string>;
}

const EMPTY_PARTS: DerivedParts = {
  caption: "",
  extractedText: "",
  ocrText: "",
  settled: true,
  thumbnailKey: Option.none(),
};

const PENDING_PARTS: DerivedParts = { ...EMPTY_PARTS, settled: false };

export const needsDerivation = (derivative: Prisma.FileUploadDerivativeModel | null) =>
  derivative === null || derivative.derivationRevision < DERIVATION_REVISION;

const assetThumbnailKey = (upload: DerivableUpload) =>
  `${upload.member.organizationId}/thumbs/${upload.id}.jpg`;

const deriveImageParts = Effect.fn("assets.deriveImageParts")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  const s3 = yield* S3Service;

  const thumbnail = yield* makeThumbnail(bytes).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ThumbnailError", () =>
      Effect.logWarning("Could not create an asset thumbnail", { fileUploadId: upload.id }).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
  if (Option.isNone(thumbnail)) return EMPTY_PARTS;

  const key = assetThumbnailKey(upload);
  yield* s3.uploadFile({
    bucket: "aphrodite",
    contentLength: thumbnail.value.bytes.byteLength,
    contentType: THUMBNAIL_MIME_TYPE,
    file: thumbnail.value.bytes,
    key,
  });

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

const derivePdfParts = Effect.fn("assets.derivePdfParts")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  return yield* extractPdfText(bytes).pipe(
    Effect.map(({ text }) => ({ ...EMPTY_PARTS, extractedText: text })),
    Effect.catchTag("PdfTextError", () =>
      Effect.logWarning("Could not extract asset PDF text", { fileUploadId: upload.id }).pipe(
        Effect.as(EMPTY_PARTS),
      ),
    ),
  );
});

const deriveParts = Effect.fn("assets.deriveParts")(function* (upload: DerivableUpload) {
  const kind = assetKind(upload.mimeType);
  const sizeLimit = kind === "text" ? TEXT_ASSET_MAX_BYTES : DERIVATION_MAX_BYTES;

  if (kind === "other" || upload.fileSize > sizeLimit) return EMPTY_PARTS;

  const bytes = yield* readUploadBytes(upload).pipe(
    Effect.map(Option.some),
    Effect.catchIf(
      (error) => error.cause._tag === "MissingObjectCause",
      () =>
        Effect.logWarning("Asset object is missing, derivation will run again later", {
          fileUploadId: upload.id,
        }).pipe(Effect.as(Option.none<Uint8Array>())),
    ),
  );
  if (Option.isNone(bytes)) return PENDING_PARTS;

  return yield* Match.value(kind).pipe(
    Match.when("image", () => deriveImageParts(upload, bytes.value)),
    Match.when("pdf", () => derivePdfParts(upload, bytes.value)),
    Match.when("text", () =>
      Effect.succeed({
        ...EMPTY_PARTS,
        extractedText: utf8Prefix(bytes.value, PDF_TEXT_MAX_BYTES),
      }),
    ),
    Match.exhaustive,
    Effect.catchTag("AssetRuntimeUnavailableError", ({ module }) =>
      Effect.logWarning("Asset runtime is unavailable, derivation will run again later", {
        fileUploadId: upload.id,
        module,
      }).pipe(Effect.as(PENDING_PARTS)),
    ),
  );
});

const computeDerivative = Effect.fn("assets.computeDerivative")(function* (
  upload: DerivableUpload,
) {
  const db = yield* PrismaService;

  const parts = yield* deriveParts(upload);
  const derivedAt = new Date(yield* Clock.currentTimeMillis);
  const fields = {
    caption: parts.caption,
    derivationRevision: parts.settled ? DERIVATION_REVISION : PENDING_DERIVATION_REVISION,
    derivedAt,
    embeddingText: assetEmbeddingText({ ...parts, fileName: upload.fileName }),
    extractedText: parts.extractedText,
    ocrText: parts.ocrText,
    thumbnailKey: Option.getOrNull(parts.thumbnailKey),
  };

  return yield* db.fileUploadDerivative.upsert({
    where: { fileUploadId: upload.id },
    create: { ...fields, fileUploadId: upload.id },
    update: fields,
  });
});

export const deriveAsset = Effect.fn("assets.deriveAsset")(function* (fileUpload: DerivableUpload) {
  yield* Effect.annotateCurrentSpan({ "asset.file_upload_id": fileUpload.id });

  if (fileUpload.derivative !== null && !needsDerivation(fileUpload.derivative)) {
    return fileUpload.derivative;
  }

  return yield* computeDerivative(fileUpload);
});
