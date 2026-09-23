import { Effect, Schema } from "effect";
import { loadUnpdf } from "#assets/runtimeCheck";

export const PDF_TEXT_MAX_BYTES = 50 * 1024;

export const PDF_TEXT_TRUNCATION_MARKER = "[truncated]";

export class PdfTextError extends Schema.TaggedError<PdfTextError>()("PdfTextError", {
  message: Schema.String,
}) {}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const TRUNCATION_SUFFIX = `\n${PDF_TEXT_TRUNCATION_MARKER}`;

const TRUNCATION_BUDGET = PDF_TEXT_MAX_BYTES - encoder.encode(TRUNCATION_SUFFIX).byteLength;

export const utf8Prefix = (bytes: Uint8Array, maxBytes: number) =>
  decoder.decode(bytes.subarray(0, maxBytes)).replace(/�+$/u, "");

const capPdfText = (text: string) => {
  const encoded = encoder.encode(text);
  if (encoded.byteLength <= PDF_TEXT_MAX_BYTES) return text;

  const head = utf8Prefix(encoded, TRUNCATION_BUDGET);
  const lineEnd = head.lastIndexOf("\n");
  const kept = lineEnd > 0 ? head.slice(0, lineEnd) : head;

  return `${kept}${TRUNCATION_SUFFIX}`;
};

const renderPages = (pages: ReadonlyArray<string>) =>
  pages.map((page, index) => `[page ${index + 1}]\n${page.trim()}`).join("\n\n");

export const extractPdfText = Effect.fn("assets.extractPdfText")(function* (bytes: Uint8Array) {
  const unpdf = yield* loadUnpdf;

  yield* Effect.annotateCurrentSpan({ "asset.bytes": bytes.byteLength });
  const extracted = yield* Effect.tryPromise({
    try: () => unpdf.extractText(new Uint8Array(bytes), { mergePages: false }),
    catch: () => new PdfTextError({ message: "Could not read the PDF text" }),
  });
  const text = capPdfText(renderPages(extracted.text));

  yield* Effect.annotateCurrentSpan({
    "asset.pdf.pages": extracted.totalPages,
    "asset.pdf.text_bytes": encoder.encode(text).byteLength,
  });

  return { text, pages: extracted.totalPages };
});
