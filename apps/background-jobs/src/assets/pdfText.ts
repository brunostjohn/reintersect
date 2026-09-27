import { Array, Effect, Schema } from "effect";
import { makePart, partsText } from "#assets/derivedPart";
import { FIGURE_HEAVY_MAX_CHARS } from "#assets/limits";
import { loadUnpdf } from "#assets/runtimeCheck";
import { capExtractedText, capParts, utf8ByteLength } from "#assets/textCap";

export class PdfTextError extends Schema.TaggedError<PdfTextError>()("PdfTextError", {
  message: Schema.String,
}) {}

export const joinPdfPages = (pages: ReadonlyArray<string>) =>
  capExtractedText(
    partsText(
      Array.map(pages, (page, index) => ({ label: String(index + 1), text: page.trim() })),
      "page",
    ),
  );

export const pdfPagePart = (page: string, index: number) => {
  const text = page.trim();

  return makePart({
    kind: "page",
    index,
    label: String(index + 1),
    text,
    figureHeavy: text.length < FIGURE_HEAVY_MAX_CHARS,
  });
};

export const extractPdfText = Effect.fn("assets.extractPdfText")(function* (bytes: Uint8Array) {
  const unpdf = yield* loadUnpdf;

  yield* Effect.annotateCurrentSpan({ "asset.bytes": bytes.byteLength });
  const extracted = yield* Effect.tryPromise({
    try: () => unpdf.extractText(new Uint8Array(bytes), { mergePages: false }),
    catch: () => new PdfTextError({ message: "Could not read the PDF text" }),
  });
  const text = joinPdfPages(extracted.text);
  const parts = capParts(Array.map(extracted.text, pdfPagePart));

  yield* Effect.annotateCurrentSpan({
    "asset.pdf.pages": extracted.totalPages,
    "asset.pdf.parts": parts.length,
    "asset.pdf.text_bytes": utf8ByteLength(text),
  });

  return { text, parts, pageCount: extracted.totalPages };
});
