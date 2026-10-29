import type { PlannedVariant } from "@reintersect/effect/imageVariants";
import type { FilePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { FilePreviewError } from "#lib/components/ui/file-preview/errors.js";
import type { FilePreviewUrls } from "#lib/components/ui/file-preview/types.js";
import type { GalleryImage } from "#lib/components/ui/image-gallery/index.js";
import { m } from "@reintersect/copy/messages";
import { planPageVariants } from "@reintersect/effect/imageVariants";
import { Effect, Fiber, Option } from "effect";
import { SvelteMap } from "svelte/reactivity";
import {
  CLICK_LOAD_MAX_BYTES,
  PAGE_MAX_RENDER_WIDTH,
} from "#lib/components/ui/file-preview/limits.js";
import { loadBytes, retainArtifact } from "./byteCache.ts";
import { destroyPdfDocument, loadPdfDocument, pdfPageSize } from "./pdf.ts";
import { renderPdfPage } from "./pdfRaster.ts";
import { loadServerPage } from "./serverPage.ts";

export interface DocumentPagesOptions {
  urls: FilePreviewUrls;
  fileName: string;
  pageCount?: number;
  renderedPageCount?: number;
}

export interface DocumentPagesMeta {
  fileId: string;
  fileName: string;
  kind: FilePreviewKind;
  openUrl?: string;
}

export interface RenderedDocumentPage {
  src: string;
  width: number;
  height: number;
  thumbnailSrc?: string;
}

interface PageSize {
  width: number;
  height: number;
}

export interface DocumentPagePlaceholder extends PageSize {
  src: string;
}

const FALLBACK_PAGE_SIZE: PageSize = { width: 1000, height: 1300 };

const THUMBNAIL_WIDTH = 160;

const [SERVER_THUMBNAIL, SERVER_PAGE] = planPageVariants();

const revokeBlobUrl = (url: string | undefined) => {
  if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
};

const pageRenderWidth = () =>
  Math.round(
    Math.min(PAGE_MAX_RENDER_WIDTH, window.innerWidth * (window.devicePixelRatio || 1) * 2),
  );

const atRenderWidth = (size: PageSize) => {
  const width = pageRenderWidth();
  return { width, height: (width * size.height) / size.width };
};

export class DocumentPages {
  readonly pages = new SvelteMap<number, RenderedDocumentPage>();
  #pageCount = $state<number>();
  #estimate = $state<PageSize>();
  #placeholder = $state.raw<DocumentPagePlaceholder>();
  readonly #urls: FilePreviewUrls;
  readonly #renderedPageCount: number;
  readonly #retainLock = Effect.unsafeMakeSemaphore(1);
  readonly #renders = new Map<number, Fiber.RuntimeFiber<void, FilePreviewError>>();
  readonly #thumbnails = new Map<number, Fiber.RuntimeFiber<void>>();
  #disposed = false;

  constructor(options: DocumentPagesOptions) {
    this.#urls = options.urls;
    this.#pageCount = options.pageCount;
    this.#renderedPageCount = options.renderedPageCount ?? 0;
  }

  get pageCount() {
    return this.#pageCount;
  }

  get estimate() {
    return this.#estimate;
  }

  usePlaceholder(placeholder: DocumentPagePlaceholder) {
    if (placeholder.src && placeholder.width > 0 && placeholder.height > 0)
      this.#placeholder = placeholder;
  }

  withDocument<A, E>(maxBytes: number, use: (pdf: PDFDocumentProxy) => Effect.Effect<A, E>) {
    const retained = retainArtifact({
      key: `pdf:${this.#urls.inline}`,
      acquire: loadBytes(this.#urls, { maxBytes }).pipe(
        Effect.flatMap(({ bytes }) => loadPdfDocument(bytes)),
      ),
      release: destroyPdfDocument,
    }).pipe(this.#retainLock.withPermits(1));

    return Effect.acquireUseRelease(
      retained,
      ({ artifact }) => this.#learn(artifact).pipe(Effect.andThen(use(artifact))),
      ({ release }) => Effect.sync(release),
    );
  }

  items(meta: DocumentPagesMeta) {
    const pageCount = Math.max(1, this.#pageCount ?? 1);
    const placeholder = this.#placeholder;
    const estimate = atRenderWidth(this.#estimate ?? placeholder ?? FALLBACK_PAGE_SIZE);

    return Array.from({ length: pageCount }, (_, index): GalleryImage => {
      const page = this.pages.get(index);
      const src = page?.src ?? "";
      const size = page?.src ? page : estimate;

      return {
        src,
        alt: m.ui_file_preview_page_alt({ fileName: meta.fileName, number: index + 1 }),
        width: size.width,
        height: size.height,
        thumbnailSrc: page?.thumbnailSrc,
        placeholderSrc: index === 0 ? placeholder?.src : undefined,
        revision: `${index}:${src ? "r" : "p"}`,
        document: {
          fileId: meta.fileId,
          fileName: meta.fileName,
          kind: meta.kind,
          page: index,
          pageCount,
          openUrl: meta.openUrl,
        },
        render: () => this.render(index),
        requestThumbnail: () => this.requestThumbnail(index),
      };
    });
  }

  render(index: number) {
    return Effect.suspend(() => {
      if (this.pages.get(index)?.src) return Effect.void;

      const fiber = this.#renders.get(index) ?? this.#startRender(index);
      return Fiber.join(fiber);
    }).pipe(Effect.orDie);
  }

  requestThumbnail(index: number) {
    if (this.#disposed || this.pages.get(index)?.thumbnailSrc || this.#thumbnails.has(index))
      return;

    const serverThumbnail = this.#serverImage(index, SERVER_THUMBNAIL);
    if (Option.isSome(serverThumbnail)) {
      this.#store(index, { thumbnailSrc: serverThumbnail.value });
      return;
    }

    const fiber = Effect.runFork(
      this.withDocument(CLICK_LOAD_MAX_BYTES, (pdf) =>
        renderPdfPage({ pdf, page: index + 1, targetWidth: THUMBNAIL_WIDTH }),
      ).pipe(
        Effect.tap(({ src }) => Effect.sync(() => this.#store(index, { thumbnailSrc: src }))),
        Effect.ignore,
        Effect.ensuring(Effect.sync(() => this.#thumbnails.delete(index))),
      ),
    );
    this.#thumbnails.set(index, fiber);
  }

  dispose() {
    this.#disposed = true;
    const fibers = [...this.#renders.values(), ...this.#thumbnails.values()];
    this.#renders.clear();
    this.#thumbnails.clear();
    if (fibers.length > 0) Effect.runFork(Fiber.interruptAll(fibers));

    for (const page of this.pages.values()) {
      revokeBlobUrl(page.src);
      revokeBlobUrl(page.thumbnailSrc);
    }
    this.pages.clear();
  }

  #serverImage(index: number, variant: PlannedVariant) {
    const { pageImage, content } = this.#urls;

    if (!pageImage || content === "direct" || index >= this.#renderedPageCount)
      return Option.none<string>();

    return Option.some(pageImage({ page: index, width: variant.width, format: variant.format }));
  }

  #startRender(index: number) {
    const clientRender = this.withDocument(CLICK_LOAD_MAX_BYTES, (pdf) =>
      renderPdfPage({ pdf, page: index + 1, targetWidth: pageRenderWidth() }),
    );
    const renderPage = Option.match(this.#serverImage(index, SERVER_PAGE), {
      onNone: () => clientRender,
      onSome: (src) =>
        loadServerPage(src).pipe(
          Effect.tap((page) => Effect.sync(() => this.#learnEstimate(page))),
          Effect.catchTag("FilePreviewFetchError", () => clientRender),
        ),
    });
    const fiber = Effect.runFork(
      renderPage.pipe(
        Effect.flatMap((rendered) => Effect.sync(() => this.#store(index, rendered))),
        Effect.ensuring(Effect.sync(() => this.#renders.delete(index))),
      ),
    );
    this.#renders.set(index, fiber);
    return fiber;
  }

  #learn(pdf: PDFDocumentProxy) {
    this.#pageCount = pdf.numPages;
    if (this.#estimate) return Effect.void;

    return pdfPageSize(pdf, 1).pipe(
      Effect.tap((size) =>
        Effect.sync(() => {
          this.#estimate = size;
        }),
      ),
      Effect.ignore,
    );
  }

  #learnEstimate(size: PageSize) {
    if (!this.#estimate && size.width > 0 && size.height > 0) this.#estimate = size;
  }

  #store(index: number, patch: Partial<RenderedDocumentPage>) {
    if (this.#disposed) {
      revokeBlobUrl(patch.src);
      revokeBlobUrl(patch.thumbnailSrc);
      return;
    }

    const current = this.pages.get(index);
    this.pages.set(index, {
      src: patch.src ?? current?.src ?? "",
      width: patch.width ?? current?.width ?? 0,
      height: patch.height ?? current?.height ?? 0,
      thumbnailSrc: patch.thumbnailSrc ?? current?.thumbnailSrc,
    });
  }
}
