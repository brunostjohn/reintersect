import type { FilePreviewUrls } from "#lib/components/ui/file-preview/types.js";
import type { GalleryImage } from "#lib/components/ui/image-gallery/index.js";
import type { DocumentPagesMeta } from "./documentPages.svelte.ts";
import type { LoadedPresentation } from "./presentation.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Option } from "effect";
import { CLICK_LOAD_MAX_BYTES } from "#lib/components/ui/file-preview/limits.js";
import { loadBytes, peekArtifact, retainArtifact } from "./byteCache.ts";
import { loadPresentation, mountPresentationSlide } from "./presentation.ts";

export interface PresentationSlidesOptions {
  urls: FilePreviewUrls;
  fileName: string;
}

const FALLBACK_SLIDE_SIZE = { width: 1280, height: 720 };

export class PresentationSlides {
  #deck = $state.raw<LoadedPresentation>();
  readonly #slideCount = $derived(this.#deck?.slideCount);
  readonly #size = $derived(
    this.#deck ? { width: this.#deck.width, height: this.#deck.height } : undefined,
  );
  readonly #ready = $derived(this.#deck !== undefined);
  readonly #key: string;
  readonly #urls: FilePreviewUrls;
  readonly #fileName: string;
  readonly #lease: { release?: () => void; disposed: boolean } = { disposed: false };

  constructor({ urls, fileName }: PresentationSlidesOptions) {
    this.#urls = urls;
    this.#fileName = fileName;
    this.#key = `pptx:${urls.inline}`;
    this.#deck = Option.getOrUndefined(peekArtifact<LoadedPresentation>(this.#key));
  }

  get slideCount() {
    return this.#slideCount;
  }

  get size() {
    return this.#size;
  }

  get ready() {
    return this.#ready;
  }

  get deck() {
    return this.#deck;
  }

  load() {
    return retainArtifact({
      key: this.#key,
      acquire: loadBytes(this.#urls, { maxBytes: CLICK_LOAD_MAX_BYTES }).pipe(
        Effect.flatMap(({ bytes }) => loadPresentation(bytes)),
      ),
      release: () => undefined,
    }).pipe(
      Effect.map(({ artifact, release }) => {
        if (this.#lease.disposed || this.#lease.release) release();
        else this.#lease.release = release;

        this.#deck = artifact;
        return { slideCount: artifact.slideCount };
      }),
      Effect.withSpan("filePreview.presentationSlides.load"),
    );
  }

  items(meta: DocumentPagesMeta) {
    const deck = this.#deck;
    const pageCount = Math.max(1, this.#slideCount ?? 1);
    const { width, height } = this.#size ?? FALLBACK_SLIDE_SIZE;

    return Array.makeBy(
      pageCount,
      (index) =>
        ({
          content: "dom",
          src: "",
          width,
          height,
          alt: m.ui_file_preview_slide_alt({ fileName: this.#fileName, number: index + 1 }),
          revision: `${index}:${deck ? "r" : "p"}`,
          document: {
            fileId: meta.fileId,
            fileName: meta.fileName,
            kind: "presentation",
            page: index,
            pageCount,
            openUrl: meta.openUrl,
          },
          mountSlide: deck ? mountPresentationSlide({ deck, index }) : undefined,
        }) satisfies GalleryImage,
    );
  }

  dispose() {
    this.#lease.disposed = true;
    this.#lease.release?.();
    this.#lease.release = undefined;
  }
}
