import type { PresentationData, renderSlide } from "@aiden0z/pptx-renderer";
import { Effect } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
} from "#lib/components/ui/file-preview/errors.js";

export interface LoadedPresentation {
  presentation: PresentationData;
  renderSlide: typeof renderSlide;
  slideCount: number;
  width: number;
  height: number;
}

export interface MountPresentationSlideOptions {
  deck: LoadedPresentation;
  index: number;
}

export const loadPresentation = (bytes: Uint8Array) =>
  Effect.gen(function* () {
    const library = yield* Effect.tryPromise({
      try: () => import("@aiden0z/pptx-renderer"),
      catch: () => new FilePreviewLibraryLoadError({ library: "pptx-renderer" }),
    });

    const files = yield* Effect.tryPromise({
      try: () => library.parseZipLazyMedia(bytes.slice().buffer, library.RECOMMENDED_ZIP_LIMITS),
      catch: () => new FilePreviewDecodeError(),
    });

    const presentation = yield* Effect.try({
      try: () => library.buildPresentation(files, { lazySlides: true }),
      catch: () => new FilePreviewDecodeError(),
    });

    return {
      presentation,
      renderSlide: library.renderSlide,
      slideCount: presentation.slides.length,
      width: presentation.width,
      height: presentation.height,
    } satisfies LoadedPresentation;
  }).pipe(Effect.withSpan("filePreview.loadPresentation"));

export const mountPresentationSlide =
  ({ deck, index }: MountPresentationSlideOptions) =>
  (host: HTMLElement) => {
    const slide = deck.presentation.slides[index];
    if (!slide) return () => undefined;

    const handle = deck.renderSlide(deck.presentation, slide, { pdfjs: false });
    host.append(handle.element);

    return () => {
      handle.dispose();
      handle.element.remove();
    };
  };
