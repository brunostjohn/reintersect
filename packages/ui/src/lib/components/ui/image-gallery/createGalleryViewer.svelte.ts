import type PhotoSwipeInstance from "photoswipe";
import type { GalleryItem, GalleryRequest } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Effect, Schema } from "effect";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { getImageGalleryAnalytics, reportImageGalleryOutcome } from "./analytics.ts";
import { bindCornerMorph } from "./cornerMorph.ts";
import {
  galleryImageLoadWindow,
  hasImageDimensions,
  needsPreparation,
  prepareGalleryImage,
} from "./dimensions.ts";
import { returnFocus } from "./focus.ts";
import { bindLightboxAttribute } from "./lightboxAttribute.ts";
import { bindGalleryKeys, visibleSlideIndex } from "./navigation.ts";
import { bindSettleMotion } from "./settleMotion.ts";
import {
  bindCroppedThumbBounds,
  bindDomSlides,
  bindPlaceholderVisibility,
  revealWhenDecoded,
} from "./slideContent.ts";
import {
  gallerySlide,
  reconcileGalleryImages,
  revealsPlaceholder,
  sameGallerySlide,
  sameSlideView,
} from "./slides.ts";
import { galleryOptions, softenReducedMotion } from "./viewerOptions.ts";

class ViewerLoadError extends Schema.TaggedError<ViewerLoadError>()("ViewerLoadError", {}) {}

interface UseGalleryViewerOptions {
  readonly images: readonly GalleryItem[];
  readonly request: GalleryRequest;
  readonly container: HTMLElement | null;
  readonly showCaption: boolean;
  onclose: () => void;
  onchange: (index: number) => void;
}

interface ViewerSession {
  closeRequested: boolean;
  keyboardFocus: boolean;
  opener: HTMLElement;
  reportedZoom: boolean;
  domSlides?: ReturnType<typeof bindDomSlides>;
}

export const createGalleryViewer = (options: UseGalleryViewerOptions) => {
  const { onclose } = options;
  const images = $derived(options.images);
  const request = $derived(options.request);
  const analytics = getImageGalleryAnalytics();
  const reportedFailures = new SvelteSet<string>();
  const documentSession = untrack(() => request.scope !== "images");
  const session: ViewerSession = {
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
  let uiVisible = $state(false);
  let zoomed = $state(false);
  const sourceImages = $derived(
    reconcileGalleryImages(
      images,
      untrack(() => sessionImages),
    ),
  );
  const activeImage = $derived(
    sessionImages.find((image) => image.key === activeKey) ??
      images.find((image) => image.key === activeKey),
  );
  const activeIndex = $derived(images.findIndex((image) => image.key === activeKey));
  const pending = $derived(
    activeImage !== undefined &&
      !activeImage.failed &&
      activeImage.content !== "dom" &&
      (activeImage.src === "" || !hasImageDimensions(activeImage)),
  );

  const reportImageFailure = (key: string) => {
    if (reportedFailures.has(key)) return;
    reportedFailures.add(key);
    if (documentSession) return;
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
    if (opener?.isConnected) returnFocus({ opener, keyboard: session.keyboardFocus });
  };

  const handleDestroy = () => {
    viewer = undefined;
    onclose();
  };

  const thumbnailFor = (slideIndex: number) => {
    const image = sessionImages[slideIndex];
    if (image?.document) return image.element;

    return image?.element.querySelector("img") ?? undefined;
  };

  const initialize = (PhotoSwipe: typeof PhotoSwipeInstance) => {
    const { container } = options;
    if (!container) return;
    const index = images.findIndex((image) => image.key === request.key);
    if (index < 0) return onclose();

    sessionImages = images;
    const pswp = new PhotoSwipe(
      galleryOptions({
        container,
        dataSource: sessionImages.map(gallerySlide),
        index,
        loop: !documentSession,
        showCaption: options.showCaption,
        motion: untrack(() => request.motion ?? "zoom"),
      }),
    );
    softenReducedMotion(pswp);
    if (request.motion === "settle") bindSettleMotion({ pswp, opener: request.opener });

    bindPlaceholderVisibility(pswp);
    pswp.addFilter(
      "thumbEl",
      (element, _data, slideIndex) => thumbnailFor(slideIndex) ?? element ?? request.opener,
    );
    const thumbnail = (slideIndex: number) => thumbnailFor(slideIndex) ?? request.opener;
    bindCroppedThumbBounds({ pswp, thumbnail });
    bindCornerMorph({ pswp, thumbnail });
    bindLightboxAttribute(pswp);
    session.domSlides = bindDomSlides(pswp);
    bindGalleryKeys({ pswp, count: () => sessionImages.length, zoomed: () => zoomed });
    pswp.on("openingAnimationStart", () => {
      uiVisible = true;
    });
    pswp.on("closingAnimationStart", () => {
      uiVisible = false;
    });
    pswp.on("openingAnimationEnd", () => {
      ready = true;
      galleryImageLoadWindow(sessionImages, pswp.currIndex).forEach((image) => {
        image.requestThumbnail?.();
      });
      if (session.closeRequested) return pswp.close();
      if (documentSession) return;
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_opened",
        properties: { source: request.source, image_count: images.length },
      });
    });
    pswp.on("moveMainScroll", (scroll) => {
      const key =
        sessionImages[visibleSlideIndex({ pswp, scroll, count: sessionImages.length })]?.key;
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
      if (!ready || documentSession) return;
      reportImageGalleryOutcome(analytics, {
        event: "image_gallery_navigated",
        properties: { source: request.source, image_count: images.length },
      });
    });
    pswp.on("zoomPanUpdate", ({ slide }) => {
      if (slide.isActive) zoomed = slide.currZoomLevel > slide.zoomLevels.fit;
      if (session.reportedZoom || slide.currZoomLevel <= slide.zoomLevels.fit) return;
      session.reportedZoom = true;
      if (documentSession) return;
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
            if (documentSession) {
              toast.error(m.ui_gallery_could_not_open_document_viewer());
              request.onfailure?.("viewer_load");
            } else {
              toast.error(m.ui_gallery_could_not_open_viewer());
              reportImageGalleryOutcome(analytics, {
                event: "image_gallery_failed",
                properties: { source: request.source, reason: "viewer_load" },
              });
            }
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
      session.domSlides?.dispose();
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
    const slides = next.map(gallerySlide);
    pswp.options.dataSource = slides;
    if (target !== pswp.currIndex) pswp.goTo(target);
    changed.forEach((index) => {
      const previous = known[index];
      const before = previous && gallerySlide(previous);
      const after = slides[index];
      if (before && after && sameSlideView(before, after)) return;
      if (before && after && revealsPlaceholder(before, after)) {
        revealWhenDecoded({
          pswp,
          index,
          data: after,
          current: () => viewer === pswp && sessionImages[index]?.src === after.src,
        });
        return;
      }

      session.domSlides?.refresh(index);
    });
  };

  const applyPrepared = (loaded: GalleryItem) => {
    if (loaded.failed && loaded.key === activeKey) reportImageFailure(loaded.key);
    if (!(viewer && ready)) return;

    updateImages(
      sessionImages.map((item) =>
        item.key === loaded.key && item.src === loaded.src ? loaded : item,
      ),
    );
  };

  const prepare = (image: GalleryItem) =>
    prepareGalleryImage(image).pipe(
      Effect.tap((loaded) => Effect.sync(() => applyPrepared(loaded))),
    );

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
    const unprepared = galleryImageLoadWindow(currentSourceImages, currentActiveIndex).filter(
      needsPreparation,
    );
    if (unprepared.length === 0) return;

    return untrack(() =>
      Effect.runCallback(Effect.forEach(unprepared, prepare, { concurrency: 3, discard: true })),
    );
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
    get uiVisible() {
      return uiVisible;
    },
    get pending() {
      return pending;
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
