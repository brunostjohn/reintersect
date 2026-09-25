import type PhotoSwipeInstance from "photoswipe";
import type { GalleryItem, GalleryRequest } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Effect, Schema } from "effect";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { getImageGalleryAnalytics, reportImageGalleryOutcome } from "./analytics.ts";
import { galleryImageLoadWindow, hasImageDimensions, prepareGalleryImage } from "./dimensions.ts";
import { gallerySlide, reconcileGalleryImages, sameGallerySlide } from "./slides.ts";

class ViewerLoadError extends Schema.TaggedError<ViewerLoadError>()("ViewerLoadError", {}) {}

interface UseGalleryViewerOptions {
  readonly images: readonly GalleryItem[];
  readonly request: GalleryRequest;
  readonly container: HTMLElement | null;
  readonly showCaption: boolean;
  onclose: () => void;
  onchange: (index: number) => void;
}

export const createGalleryViewer = (options: UseGalleryViewerOptions) => {
  const { onclose } = options;
  const images = $derived(options.images);
  const request = $derived(options.request);
  const analytics = getImageGalleryAnalytics();
  const reportedFailures = new SvelteSet<string>();
  const session = {
    closeRequested: false,
    keyboardFocus: untrack(() => request.keyboard),
    opener: untrack(() => request.opener),
    reportedZoom: false,
  };

  let viewer = $state.raw<PhotoSwipeInstance>();
  let activeKey = $state(untrack(() => request.key));
  let thumbnailKey = $state(untrack(() => request.key));
  let sessionImages = $state.raw<readonly GalleryItem[]>([]);
  let ready = $state(false);
  let zoomed = $state(false);
  const sourceImages = $derived(
    reconcileGalleryImages(
      images,
      untrack(() => sessionImages),
    ),
  );
  const activeImage = $derived(sessionImages.find((image) => image.key === activeKey));
  const activeIndex = $derived(images.findIndex((image) => image.key === activeKey));

  const reportImageFailure = (key: string) => {
    if (reportedFailures.has(key)) return;
    reportedFailures.add(key);
    reportImageGalleryOutcome(analytics, {
      event: "image_gallery_failed",
      properties: { source: request.source, reason: "image_load" },
    });
  };

  const close = () => {
    if (!viewer) return onclose();
    if (!ready) {
      session.closeRequested = true;
      return;
    }
    viewer.close();
  };

  const restoreFocus = (event: Event) => {
    event.preventDefault();
    const activeElement = images.find((image) => image.key === activeKey)?.element;
    const activeButton = activeElement?.matches("button")
      ? activeElement
      : activeElement?.querySelector<HTMLElement>("button");
    const opener = session.opener.isConnected ? session.opener : activeButton;
    if (!opener?.isConnected) return;

    if (!session.keyboardFocus) {
      opener.dataset.galleryPointerFocus = "";
      const clear = () => {
        delete opener.dataset.galleryPointerFocus;
        opener.removeEventListener("blur", clear);
        opener.removeEventListener("keydown", clear);
      };
      opener.addEventListener("blur", clear, { once: true });
      opener.addEventListener("keydown", clear, { once: true });
    }

    opener.focus({ preventScroll: true });
  };

  const handleDestroy = () => {
    viewer = undefined;
    onclose();
  };

  const initialize = (PhotoSwipe: typeof PhotoSwipeInstance) => {
    const { container } = options;
    if (!container) return;
    const index = images.findIndex((image) => image.key === request.key);
    if (index < 0) return onclose();

    sessionImages = images;
    const pswp = new PhotoSwipe({
      appendToEl: container,
      dataSource: sessionImages.map(gallerySlide),
      index,
      mainClass: "image-gallery",
      loop: true,
      arrowPrev: false,
      arrowNext: false,
      zoom: false,
      close: false,
      counter: false,
      allowPanToNext: false,
      trapFocus: false,
      returnFocus: false,
      escKey: false,
      imageClickAction: "zoom",
      bgClickAction: "close",
      doubleTapAction: "zoom",
      secondaryZoomLevel: (levels) => Math.max(1, levels.fit * 2),
      maxZoomLevel: (levels) => Math.max(2, levels.fit * 4),
      bgOpacity: 0.98,
      preload: [1, 1],
      padding: { top: 72, bottom: options.showCaption ? 128 : 88, left: 16, right: 16 },
      errorMsg: m.ui_gallery_could_not_load_image(),
      showHideAnimationType: "zoom",
    });

    pswp.on("contentAppendImage", ({ content }) => {
      if (!content.isLoading() && content.placeholder?.element) {
        content.placeholder.element.style.visibility = "hidden";
      }
    });
    pswp.on("loadComplete", ({ content }) => {
      if (content.element?.isConnected && !content.isDecoding && content.placeholder?.element) {
        content.placeholder.element.style.visibility = "hidden";
      }
    });
    pswp.on("contentResize", ({ content, width, height }) => {
      const placeholder = content.placeholder?.element;
      if (placeholder && width > 0 && height > 0) {
        placeholder.style.aspectRatio = `${width} / ${height}`;
      }
    });
    pswp.addFilter(
      "thumbEl",
      (element, _data, slideIndex) =>
        sessionImages[slideIndex]?.element.querySelector("img") ?? element ?? request.opener,
    );
    pswp.on("keydown", (event) => {
      if (event.originalEvent.key === "Tab") event.preventDefault();
      const key = event.originalEvent;
      if (
        sessionImages.length === 2 &&
        !zoomed &&
        !key.altKey &&
        !key.ctrlKey &&
        !key.metaKey &&
        !key.shiftKey &&
        (key.key === "ArrowLeft" || key.key === "ArrowRight")
      ) {
        event.preventDefault();
        key.preventDefault();
        pswp.goTo(1 - pswp.currIndex);
      }
    });
    pswp.on("openingAnimationEnd", () => {
      ready = true;
      if (session.closeRequested) return pswp.close();
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_opened",
        properties: { source: request.source, image_count: images.length },
      });
    });
    pswp.on("moveMainScroll", ({ x, dragging }) => {
      const offset = dragging
        ? (pswp.mainScroll.getCurrSlideX() - x) / pswp.mainScroll.slideWidth
        : 0;
      const count = sessionImages.length;
      const position = Math.round(pswp.potentialIndex + offset);
      const visibleIndex = pswp.canLoop()
        ? ((position % count) + count) % count
        : Math.max(0, Math.min(count - 1, position));
      const key = sessionImages[visibleIndex]?.key;
      if (key) thumbnailKey = key;
    });
    pswp.on("change", () => {
      options.onchange(pswp.currIndex);
      const key = sessionImages[pswp.currIndex]?.key;
      if (key) thumbnailKey = key;
      if (!key || key === activeKey) return;
      activeKey = key;
      if (sessionImages[pswp.currIndex]?.failed || pswp.currSlide?.content.isError())
        reportImageFailure(key);
      if (!ready) return;
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_navigated",
        properties: { source: request.source, image_count: images.length },
      });
    });
    pswp.on("zoomPanUpdate", ({ slide }) => {
      if (slide.isActive) zoomed = slide.currZoomLevel > slide.zoomLevels.fit;
      if (session.reportedZoom || slide.currZoomLevel <= slide.zoomLevels.fit) return;
      session.reportedZoom = true;
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_zoomed",
        properties: { source: request.source },
      });
    });
    pswp.on("loadError", ({ slide }) => {
      const key = sessionImages[slide.index]?.key;
      if (key && slide.isActive) reportImageFailure(key);
    });
    pswp.on("destroy", handleDestroy);
    viewer = pswp;
    pswp.init();
    pswp.element?.removeAttribute("role");
    pswp.element?.removeAttribute("tabindex");
  };

  $effect(() => {
    const recordKeyboard = () => {
      session.keyboardFocus = true;
    };
    const recordPointer = () => {
      session.keyboardFocus = false;
    };
    document.addEventListener("keydown", recordKeyboard, true);
    document.addEventListener("pointerdown", recordPointer, true);
    const cancel = Effect.runCallback(
      Effect.tryPromise({
        try: () => import("photoswipe"),
        catch: () => new ViewerLoadError(),
      }).pipe(
        Effect.match({
          onSuccess: ({ default: PhotoSwipe }) => initialize(PhotoSwipe),
          onFailure: () => {
            toast.error(m.ui_gallery_could_not_open_viewer());
            reportImageGalleryOutcome(analytics, {
              event: "image_gallery_failed",
              properties: { source: request.source, reason: "viewer_load" },
            });
            onclose();
          },
        }),
      ),
    );
    return () => {
      document.removeEventListener("keydown", recordKeyboard, true);
      document.removeEventListener("pointerdown", recordPointer, true);
      cancel();
      const activeViewer = viewer;
      viewer = undefined;
      activeViewer?.off("destroy", handleDestroy);
      activeViewer?.destroy();
    };
  });

  const updateImages = (next: readonly GalleryItem[]) => {
    if (!viewer) return;
    const pswp = viewer;
    if (next.length === 0) return close();
    const known = sessionImages;
    const changed = Array.from(
      { length: Math.max(known.length, next.length) },
      (_, index) => index,
    ).filter((index) => !sameGallerySlide(known[index], next[index]));
    sessionImages = next;
    if (changed.length === 0) return;

    const selected = next.findIndex((image) => image.key === activeKey);
    const target = selected < 0 ? Math.min(pswp.currIndex, next.length - 1) : selected;
    const targetImage = next[target];
    if (selected < 0 && targetImage) {
      activeKey = targetImage.key;
      thumbnailKey = targetImage.key;
    }
    pswp.options.dataSource = next.map(gallerySlide);
    pswp.goTo(target);
    changed.forEach((index) => {
      pswp.refreshSlideContent(index);
    });
  };

  $effect(() => {
    const currentImages = sourceImages;
    if (currentImages.length === 0) return untrack(onclose);
    if (!ready) return;
    untrack(() => updateImages(currentImages));
  });

  $effect(() => {
    if (!(ready && viewer)) return;
    const currentImages = images;
    const currentActiveKey = activeKey;
    const currentSourceImages = untrack(() => reconcileGalleryImages(currentImages, sessionImages));
    const currentActiveIndex = currentSourceImages.findIndex(
      (image) => image.key === currentActiveKey,
    );
    const pending = galleryImageLoadWindow(currentSourceImages, currentActiveIndex).filter(
      (image) => !hasImageDimensions(image),
    );
    if (pending.length === 0) return;

    const prepare = (image: GalleryItem) =>
      prepareGalleryImage(image).pipe(
        Effect.tap((loaded) =>
          Effect.sync(() => {
            updateImages(
              sessionImages.map((item) =>
                item.key === loaded.key && item.src === loaded.src ? loaded : item,
              ),
            );
            if (loaded.failed && loaded.key === activeKey) reportImageFailure(loaded.key);
          }),
        ),
      );

    return Effect.runCallback(Effect.forEach(pending, prepare, { concurrency: 3, discard: true }));
  });

  return {
    get activeImage() {
      return activeImage;
    },
    get activeIndex() {
      return activeIndex;
    },
    get thumbnailKey() {
      return thumbnailKey;
    },
    get ready() {
      return ready;
    },
    get zoomed() {
      return zoomed;
    },
    close,
    restoreFocus,
    select: (index: number) => viewer?.goTo(index),
    toggleZoom: () => viewer?.toggleZoom(),
  };
};
