import type { PDFDocumentProxy } from "pdfjs-dist";
import { Effect } from "effect";
import { FilePreviewRenderError } from "#lib/components/ui/file-preview/errors.js";

export interface RenderPdfPageOptions {
  pdf: Pick<PDFDocumentProxy, "getPage">;
  page: number;
  targetWidth: number;
}

interface RasterSurface {
  canvas: HTMLCanvasElement;
  encode: (type: string, quality: number) => Promise<Blob | null>;
}

const WEBP_QUALITY = 0.85;

export const PDF_RENDER_PERMITS = Effect.unsafeMakeSemaphore(2);

const rasterSurface = (width: number, height: number): RasterSurface => {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    return {
      canvas: canvas as unknown as HTMLCanvasElement,
      encode: (type, quality) => canvas.convertToBlob({ type, quality }),
    };
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return {
    canvas,
    encode: (type, quality) =>
      new Promise((resolve) => {
        canvas.toBlob(resolve, type, quality);
      }),
  };
};

const encodeSurface = (surface: RasterSurface) =>
  Effect.tryPromise({
    try: async () => {
      const webp = await surface.encode("image/webp", WEBP_QUALITY);
      if (webp?.type === "image/webp") return webp;

      return surface.encode("image/jpeg", WEBP_QUALITY);
    },
    catch: () => new FilePreviewRenderError(),
  }).pipe(Effect.flatMap((blob) => (blob ? Effect.succeed(blob) : new FilePreviewRenderError())));

export const rasterizePdfPage = ({ pdf, page, targetWidth }: RenderPdfPageOptions) =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => pdf.getPage(page),
      catch: () => new FilePreviewRenderError(),
    }),
    (pdfPage) => {
      const scale = targetWidth / pdfPage.getViewport({ scale: 1 }).width;
      const viewport = pdfPage.getViewport({ scale });
      const width = Math.max(1, Math.round(viewport.width));
      const height = Math.max(1, Math.round(viewport.height));
      const surface = rasterSurface(width, height);

      return Effect.tryPromise({
        try: (signal) => {
          const task = pdfPage.render({ canvas: surface.canvas, viewport });
          signal.addEventListener("abort", () => task.cancel());
          return task.promise;
        },
        catch: () => new FilePreviewRenderError(),
      }).pipe(
        Effect.andThen(encodeSurface(surface)),
        Effect.map((blob) => ({ blob, width, height })),
      );
    },
    (pdfPage) => Effect.sync(() => pdfPage.cleanup()),
  ).pipe(PDF_RENDER_PERMITS.withPermits(1), Effect.withSpan("filePreview.rasterizePdfPage"));

export const renderPdfPage = (options: RenderPdfPageOptions) =>
  rasterizePdfPage(options).pipe(
    Effect.map(({ blob, width, height }) => ({ src: URL.createObjectURL(blob), width, height })),
  );
