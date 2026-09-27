import type { DerivableUpload, DerivedParts } from "#assets/types";
import { Array, Effect, Option } from "effect";
import { EMPTY_PARTS } from "#assets/derivedParts";
import { isScannedDocument, ocrScannedPages } from "#assets/pdfOcr";
import { extractPdfText, joinPdfPages } from "#assets/pdfText";

export const derivePdfParts = Effect.fn("assets.derivePdfParts")(function* (
  upload: DerivableUpload,
  bytes: Uint8Array,
) {
  const extracted = yield* extractPdfText(bytes).pipe(
    Effect.map(Option.some),
    Effect.catchTag("PdfTextError", () =>
      Effect.logWarning("Could not extract asset PDF text", { fileUploadId: upload.id }).pipe(
        Effect.as(Option.none()),
      ),
    ),
  );
  if (Option.isNone(extracted)) return EMPTY_PARTS;

  const { pageCount, parts, text } = extracted.value;
  const recognised = yield* Effect.if(isScannedDocument(parts), {
    onTrue: () =>
      ocrScannedPages({ bytes, fileUploadId: upload.id, parts }).pipe(
        Effect.catchTag("PdfRenderError", () =>
          Effect.logWarning("Could not read a scanned asset PDF", { fileUploadId: upload.id }).pipe(
            Effect.as(parts),
          ),
        ),
      ),
    onFalse: () => Effect.succeed(parts),
  });
  const ocrApplied = Array.some(recognised, ({ ocr }) => ocr);

  return {
    ...EMPTY_PARTS,
    extractedText: ocrApplied ? joinPdfPages(Array.map(recognised, (part) => part.text)) : text,
    parts: recognised,
    pageCount: Option.some(pageCount),
  } satisfies DerivedParts;
});
