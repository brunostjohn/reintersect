import type { FileUpload, Prisma } from "@reintersect/database";
import type { AssetKind } from "@reintersect/effect/types";
import type { DerivableUpload } from "#assets/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { assetEmbeddingText, assetMediaCategory } from "#assets/assetDocument";
import { deriveParts } from "#assets/deriveParts";
import { storedPartKind } from "#assets/partKinds";
import { DocumentSummaryScheduler } from "#services/documentSummaryScheduling";

export const PENDING_DERIVATION_REVISION = 0;

export const DERIVATION_REVISIONS = {
  image: 1,
  text: 2,
  pdf: 3,
  document: 3,
  spreadsheet: 3,
  presentation: 3,
  audio: 2,
  font: 1,
  iwork: 2,
  video: 2,
  other: 1,
} satisfies Record<AssetKind, number>;

export const derivationRevision = (upload: Pick<FileUpload, "fileName" | "mimeType">) =>
  DERIVATION_REVISIONS[assetMediaCategory(upload)];

export const needsDerivation = (
  upload: Pick<FileUpload, "fileName" | "mimeType"> & {
    readonly derivative: Prisma.FileUploadDerivativeModel | null;
  },
) =>
  upload.derivative === null || upload.derivative.derivationRevision < derivationRevision(upload);

const computeDerivative = Effect.fn("assets.computeDerivative")(function* (
  upload: DerivableUpload,
) {
  const db = yield* PrismaService;
  const summaries = yield* DocumentSummaryScheduler;

  const derived = yield* deriveParts(upload);
  const revision = derived.settled ? derivationRevision(upload) : PENDING_DERIVATION_REVISION;
  const derivedAt = new Date(yield* Clock.currentTimeMillis);
  const fields = {
    caption: derived.caption,
    derivationRevision: revision,
    derivedAt,
    embeddingText: assetEmbeddingText({ ...derived, fileName: upload.fileName }),
    extractedText: derived.extractedText,
    ocrText: derived.ocrText,
    partCount: derived.parts.length,
    thumbnailKey: Option.getOrNull(derived.thumbnailKey),
  };
  const parts = Array.map(derived.parts, (part) => ({
    fileUploadId: upload.id,
    kind: storedPartKind(part.kind),
    index: part.index,
    label: part.label,
    text: part.text,
    charCount: part.charCount,
    figureHeavy: part.figureHeavy,
    ocr: part.ocr,
    meta: Option.getOrUndefined(part.meta),
    revision,
  }));

  yield* Effect.annotateCurrentSpan({ "asset.parts": parts.length, "asset.revision": revision });
  const derivative = yield* db.$transaction(
    Effect.gen(function* () {
      const saved = yield* db.fileUploadDerivative.upsert({
        where: { fileUploadId: upload.id },
        create: { ...fields, fileUploadId: upload.id },
        update: fields,
      });

      yield* db.fileUploadPart.deleteMany({ where: { fileUploadId: upload.id } });
      yield* db.fileUploadPart
        .createMany({ data: parts })
        .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(parts)));
      yield* Option.match(derived.pageCount, {
        onNone: () => Effect.void,
        onSome: (pageCount) =>
          db.fileUpload.updateMany({
            where: { id: upload.id, pageCount: null },
            data: { pageCount },
          }),
      });

      return saved;
    }),
  );

  yield* summaries
    .scheduleSummary({ fileUploadId: upload.id, derivationRevision: revision })
    .pipe(Effect.when(() => derivative.partCount > 0 && derivative.summarizedRevision < revision));

  return derivative;
});

export const deriveAsset = Effect.fn("assets.deriveAsset")(function* (fileUpload: DerivableUpload) {
  yield* Effect.annotateCurrentSpan({ "asset.file_upload_id": fileUpload.id });

  if (fileUpload.derivative !== null && !needsDerivation(fileUpload)) {
    return fileUpload.derivative;
  }

  return yield* computeDerivative(fileUpload);
});
