import type { PDFiumDocument } from "@hyzyla/pdfium";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { Array, Effect, Schema } from "effect";
import { invalidatePdfium, loadPdfium, loadSharp } from "#assets/runtimeCheck";

const PDF_MAX_UPSCALE = 2;

export class PdfRenderError extends Schema.TaggedError<PdfRenderError>()("PdfRenderError", {
  message: Schema.String,
}) {}

class PdfiumAbortedError extends Schema.TaggedError<PdfiumAbortedError>()(
  "PdfiumAbortedError",
  {},
) {}

export interface RenderedPdfPage {
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly pageCount: number;
}

interface PdfiumCallOptions<A> {
  readonly run: () => Promise<A>;
  readonly message: string;
}

const callPdfium = <A>({ run, message }: PdfiumCallOptions<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) =>
      cause instanceof WebAssembly.RuntimeError
        ? new PdfiumAbortedError()
        : new PdfRenderError({ message }),
  }).pipe(
    Effect.catchTag("PdfiumAbortedError", () =>
      invalidatePdfium.pipe(
        Effect.zipRight(Effect.fail(new PdfRenderError({ message: "PDFium aborted" }))),
      ),
    ),
  );

const renderEdge = (points: number, scale: number) => Math.max(1, Math.round(points * scale));

export interface RenderPdfPagesOptions {
  readonly bytes: Uint8Array;
  readonly pages: ReadonlyArray<number>;
  readonly maxWidth: number;
}

export interface RenderedPdfPageImage extends RenderedPdfPage {
  readonly page: number;
}

const renderPageBitmap = (document: PDFiumDocument, index: number, maxWidth: number) => {
  const page = document.getPage(index);
  const { originalWidth, originalHeight } = page.getOriginalSize();
  const scale = Math.min(maxWidth / Math.max(originalWidth, originalHeight), PDF_MAX_UPSCALE);

  return page.render({
    render: "bitmap",
    width: renderEdge(originalWidth, scale),
    height: renderEdge(originalHeight, scale),
  });
};

interface EncodePageOptions {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

const encodePagePng = Effect.fn("assets.encodePdfPage")(function* ({
  data,
  height,
  width,
}: EncodePageOptions) {
  const sharp = yield* loadSharp;

  const png = yield* Effect.tryPromise({
    try: () =>
      sharp(Buffer.from(data), { raw: { width, height, channels: 4 } })
        .flatten({ background: "#ffffff" })
        .png()
        .toBuffer(),
    catch: () => new PdfRenderError({ message: "Could not encode a PDF page" }),
  });

  return new Uint8Array(png);
});

export const renderPdfPages = Effect.fn("assets.renderPdfPages")(function* ({
  bytes,
  maxWidth,
  pages,
}: RenderPdfPagesOptions) {
  const pdfium = yield* loadPdfium;

  yield* Effect.annotateCurrentSpan({
    "asset.bytes": bytes.byteLength,
    "asset.pdf.requested_pages": pages.length,
  });

  return yield* Effect.acquireUseRelease(
    callPdfium({ run: () => pdfium.loadDocument(bytes), message: "Could not open the PDF" }),
    (document) => {
      const pageCount = document.getPageCount();

      return Effect.forEach(
        Array.filter(pages, (page) => page >= 0 && page < pageCount),
        (page) =>
          callPdfium({
            run: () => renderPageBitmap(document, page, maxWidth),
            message: "Could not render a PDF page",
          }).pipe(
            Effect.flatMap((bitmap) =>
              encodePagePng(bitmap).pipe(
                Effect.map(
                  (png): RenderedPdfPageImage => ({
                    page,
                    png,
                    width: bitmap.width,
                    height: bitmap.height,
                    pageCount,
                  }),
                ),
              ),
            ),
          ),
      );
    },
    (document) => Effect.try(() => document.destroy()).pipe(Effect.ignore),
  );
});

export const renderPdfSourceImage = Effect.fn("assets.renderPdfSourceImage")(function* (
  bytes: Uint8Array,
) {
  const rendered = yield* renderPdfPages({ bytes, pages: [0], maxWidth: ATTACHMENT_MAX_WIDTH });
  const first = yield* Array.head(rendered).pipe(
    Effect.mapError(() => new PdfRenderError({ message: "Could not render the first PDF page" })),
  );

  yield* Effect.annotateCurrentSpan({ "asset.pdf.pages": first.pageCount });

  return first satisfies RenderedPdfPage;
});
