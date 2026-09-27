import type { RenderedPdfPageImage } from "#assets/pdfRender";
import type { DerivedPart } from "#assets/types";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { captionImage, captioningActive } from "#assets/caption";
import { FIGURE_HEAVY_MAX_CHARS, OCR_PAGES_MAX, SCANNED_PAGE_MAX_CHARS } from "#assets/limits";
import { PdfRenderError, renderPdfPages } from "#assets/pdfRender";
import { pdfPagePart } from "#assets/pdfText";
import { loadSharp } from "#assets/runtimeCheck";

const OCR_RENDER_MAX_WIDTH = 1536;

const OCR_JPEG_QUALITY = 82;

const OCR_CONCURRENCY = 3;

const OCR_MEDIA_TYPE = "image/jpeg";

export interface OcrScannedPagesOptions {
  readonly bytes: Uint8Array;
  readonly fileUploadId: string;
  readonly parts: ReadonlyArray<DerivedPart>;
}

export const isScannedDocument = (parts: ReadonlyArray<DerivedPart>) =>
  Array.reduce(parts, 0, (total, part) => total + part.charCount) < FIGURE_HEAVY_MAX_CHARS;

const encodeJpeg = Effect.fn("assets.ocr.encodeJpeg")(function* (png: Uint8Array) {
  const sharp = yield* loadSharp;

  return yield* Effect.tryPromise({
    try: () => sharp(png).jpeg({ quality: OCR_JPEG_QUALITY }).toBuffer(),
    catch: () => new PdfRenderError({ message: "Could not encode a PDF page" }),
  }).pipe(Effect.map((buffer) => new Uint8Array(buffer)));
});

const pageOcrText = Effect.fn("assets.ocr.page")(function* (
  { page, png }: RenderedPdfPageImage,
  fileUploadId: string,
) {
  const jpeg = yield* encodeJpeg(png);

  const captioned = yield* captionImage({ bytes: jpeg, mediaType: OCR_MEDIA_TYPE }).pipe(
    Effect.catchTag("CaptionError", () =>
      Effect.logWarning("Could not read the text of a scanned PDF page", {
        fileUploadId,
        pageIndex: page,
      }).pipe(Effect.as(Option.none<{ readonly caption: string; readonly ocrText: string }>())),
    ),
  );

  return pipe(
    captioned,
    Option.map(({ ocrText }) => ocrText),
    Option.filter((text) => text.length > 0),
    Option.map((text) => [page, text] as const),
  );
});

const ocrPart = (part: DerivedPart, text: string): DerivedPart => ({
  ...pdfPagePart(text, part.index),
  ocr: true,
});

export const ocrScannedPages = Effect.fn("assets.ocrScannedPages")(function* ({
  bytes,
  fileUploadId,
  parts,
}: OcrScannedPagesOptions) {
  const active = yield* captioningActive;

  const pages = pipe(
    parts,
    Array.filter((part) => part.charCount < SCANNED_PAGE_MAX_CHARS),
    Array.take(OCR_PAGES_MAX),
    Array.map(({ index }) => index),
  );
  if (!active || Array.isEmptyReadonlyArray(pages)) return parts;

  const rendered = yield* renderPdfPages({ bytes, pages, maxWidth: OCR_RENDER_MAX_WIDTH });
  const recognised = yield* Effect.forEach(rendered, (image) => pageOcrText(image, fileUploadId), {
    concurrency: OCR_CONCURRENCY,
  });
  const textByPage = HashMap.fromIterable(Array.getSomes(recognised));

  yield* Effect.annotateCurrentSpan({
    "asset.ocr.requested_pages": pages.length,
    "asset.ocr.recognised_pages": HashMap.size(textByPage),
  });

  return Array.map(parts, (part) =>
    Option.match(HashMap.get(textByPage, part.index), {
      onNone: () => part,
      onSome: (text) => ocrPart(part, text),
    }),
  );
});
