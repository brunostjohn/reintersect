import type { DerivableUpload, DerivedParts } from "#assets/types";
import { type FilePreviewKind, filePreviewKind } from "@reintersect/effect/types";
import { Effect, Match, Option } from "effect";
import { assetMediaCategory } from "#assets/assetDocument";
import { makePart } from "#assets/derivedPart";
import { EMPTY_PARTS, PENDING_PARTS } from "#assets/derivedParts";
import { deriveImageParts } from "#assets/deriveImageParts";
import { derivePdfParts } from "#assets/derivePdfParts";
import { iworkPreviewPdf } from "#assets/iworkPreview";
import {
  DERIVATION_MAX_BYTES,
  OFFICE_DERIVATION_MAX_BYTES,
  TEXT_ASSET_MAX_BYTES,
} from "#assets/limits";
import { type ExtractOfficeTextOptions, extractOfficeText } from "#assets/officeText";
import { readUploadBytes } from "#assets/readUploadBytes";
import { EXTRACTED_TEXT_MAX_BYTES, utf8Prefix } from "#assets/textCap";
import { deriveVideoParts } from "#assets/videoDerivation";
import { deriveVoiceMemoParts } from "#assets/voiceMemoDerivation";

const derivationSizeLimit = (kind: FilePreviewKind) =>
  Match.value(kind).pipe(
    Match.when(Match.is("image", "pdf"), () => Option.some(DERIVATION_MAX_BYTES)),
    Match.when("text", () => Option.some(TEXT_ASSET_MAX_BYTES)),
    Match.when(Match.is("document", "spreadsheet", "presentation", "iwork"), () =>
      Option.some(OFFICE_DERIVATION_MAX_BYTES),
    ),
    Match.when(Match.is("audio", "font", "other"), () => Option.none<number>()),
    Match.exhaustive,
  );

const textParts = (upload: DerivableUpload, bytes: Uint8Array) => {
  const text = new TextDecoder().decode(bytes);

  return {
    ...EMPTY_PARTS,
    extractedText: utf8Prefix(bytes, EXTRACTED_TEXT_MAX_BYTES),
    parts:
      text.trim().length === 0
        ? []
        : [makePart({ kind: "section", index: 0, label: upload.fileName, text })],
  } satisfies DerivedParts;
};

interface DeriveOfficePartsOptions {
  readonly bytes: Uint8Array;
  readonly kind: ExtractOfficeTextOptions["kind"];
  readonly upload: DerivableUpload;
}

const deriveOfficeParts = Effect.fn("assets.deriveOfficeParts")(function* ({
  bytes,
  kind,
  upload,
}: DeriveOfficePartsOptions) {
  return yield* extractOfficeText({
    bytes,
    fileName: upload.fileName,
    kind,
    mimeType: upload.mimeType,
  }).pipe(
    Effect.map(({ parts, text }) => ({ ...EMPTY_PARTS, extractedText: text, parts })),
    Effect.catchTag("OfficeTextError", ({ reason }) =>
      Effect.logWarning("Could not extract asset office text", {
        fileUploadId: upload.id,
        reason,
      }).pipe(Effect.as(EMPTY_PARTS)),
    ),
  );
});

const deriveIworkParts = Effect.fn("assets.deriveIworkParts")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  const preview = yield* iworkPreviewPdf(bytes).pipe(
    Effect.catchTag("IworkPreviewError", () =>
      Effect.logWarning("Could not open an asset iWork package", { fileUploadId: upload.id }).pipe(
        Effect.as(Option.none<Uint8Array>()),
      ),
    ),
  );

  return yield* Option.match(preview, {
    onNone: () => Effect.succeed(EMPTY_PARTS),
    onSome: (pdf) => derivePdfParts(upload, pdf),
  });
});

export const deriveParts = Effect.fn("assets.deriveParts")(function* (upload: DerivableUpload) {
  if (assetMediaCategory(upload) === "video") return yield* deriveVideoParts(upload);

  const kind = filePreviewKind(upload);
  const voiceMemo = yield* Effect.if(kind === "audio", {
    onTrue: () => deriveVoiceMemoParts(upload),
    onFalse: () => Effect.succeed(Option.none<DerivedParts>()),
  });

  if (Option.isSome(voiceMemo)) return voiceMemo.value;

  const readable = Option.filter(derivationSizeLimit(kind), (limit) => upload.fileSize <= limit);
  if (Option.isNone(readable)) return EMPTY_PARTS;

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
    Match.when("text", () => Effect.succeed(textParts(upload, bytes.value))),
    Match.when(Match.is("document", "spreadsheet", "presentation"), (officeKind) =>
      deriveOfficeParts({ bytes: bytes.value, kind: officeKind, upload }),
    ),
    Match.when("iwork", () => deriveIworkParts(upload, bytes.value)),
    Match.when(Match.is("audio", "font", "other"), () => Effect.succeed(EMPTY_PARTS)),
    Match.exhaustive,
    Effect.catchTag("AssetRuntimeUnavailableError", ({ module }) =>
      Effect.logWarning("Asset runtime is unavailable, derivation will run again later", {
        fileUploadId: upload.id,
        module,
      }).pipe(Effect.as(PENDING_PARTS)),
    ),
  );
});
