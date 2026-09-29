import type { PDFDocumentProxy } from "pdfjs-dist";
import { Effect } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
} from "#lib/components/ui/file-preview/errors.js";

const importPdfjs = Effect.tryPromise({
  try: () =>
    Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker"),
    ]),
  catch: () => new FilePreviewLibraryLoadError({ library: "pdfjs" }),
}).pipe(
  Effect.map(([pdfjs, { default: PdfWorker }]) => {
    pdfjs.GlobalWorkerOptions.workerPort ??= new PdfWorker();
    return pdfjs;
  }),
);

export const loadPdfjs = Effect.runSync(Effect.cached(importPdfjs));

export const loadPdfDocument = (bytes: Uint8Array) =>
  loadPdfjs.pipe(
    Effect.flatMap((pdfjs) =>
      Effect.tryPromise({
        try: () => pdfjs.getDocument({ data: bytes.slice() }).promise,
        catch: () => new FilePreviewDecodeError(),
      }),
    ),
  );

export const destroyPdfDocument = (pdf: PDFDocumentProxy) => {
  void pdf.loadingTask.destroy();
};

export const pdfPageSize = (pdf: Pick<PDFDocumentProxy, "getPage">, pageNumber: number) =>
  Effect.tryPromise({
    try: () => pdf.getPage(pageNumber),
    catch: () => new FilePreviewDecodeError(),
  }).pipe(
    Effect.map((page) => {
      const { width, height } = page.getViewport({ scale: 1 });
      return { width, height };
    }),
  );

export const countPdfPages = (bytes: Uint8Array) =>
  Effect.acquireUseRelease(
    loadPdfDocument(bytes),
    (pdf) => Effect.succeed(pdf.numPages),
    (pdf) => Effect.sync(() => destroyPdfDocument(pdf)),
  ).pipe(Effect.withSpan("filePreview.countPdfPages"));
