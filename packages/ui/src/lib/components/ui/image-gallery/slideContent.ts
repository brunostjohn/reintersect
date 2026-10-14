import type PhotoSwipe from "photoswipe";
import type { SlideData } from "photoswipe";
import type { GallerySlideData } from "./slides.ts";
import type { GalleryImage } from "./types.ts";
import { Effect } from "effect";
import { decodeGalleryImage } from "./dimensions.ts";

export interface RevealSlideImageOptions {
  pswp: PhotoSwipe;
  index: number;
  image: HTMLImageElement;
  data: GallerySlideData;
}

export interface RevealWhenDecodedOptions {
  pswp: PhotoSwipe;
  index: number;
  data: GallerySlideData;
  current: () => boolean;
}

export interface CroppedThumbBoundsOptions {
  pswp: PhotoSwipe;
  thumbnail: (index: number) => HTMLElement | undefined;
}

export const bindPlaceholderVisibility = (pswp: PhotoSwipe) => {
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
};

const domPlaceholder = (data: Pick<GallerySlideData, "placeholderSrc" | "snapshot">) => {
  if (data.placeholderSrc) {
    const image = document.createElement("img");
    image.className = "pswp-dom-placeholder";
    image.alt = "";
    image.decoding = "sync";
    image.src = data.placeholderSrc;
    return image;
  }

  const clone = data.snapshot?.cloneNode(true);
  return clone instanceof Element ? clone : undefined;
};

export const bindDomSlides = (pswp: PhotoSwipe) => {
  const teardowns = new Map<HTMLElement, () => void>();
  const dispose = (host: HTMLElement) => {
    const teardown = teardowns.get(host);
    teardowns.delete(host);
    teardown?.();
  };
  const disposeAll = () => {
    Array.from(teardowns.keys()).forEach(dispose);
  };

  pswp.on("contentLoad", (event) => {
    const { content } = event;
    if (content.type !== "dom") return;
    event.preventDefault();
    const host = document.createElement("div");
    host.className = "pswp__content pswp-dom-slide";
    content.element = host;
    content.state = "loaded";
    content.placeholder?.element?.style.setProperty("display", "none");
  });
  const placeholders = new Map<HTMLElement, Element>();
  const showPlaceholder = (
    host: HTMLElement,
    data: Pick<GallerySlideData, "placeholderSrc" | "snapshot">,
  ) => {
    const placeholder = placeholders.has(host) ? undefined : domPlaceholder(data);
    if (!placeholder) return;

    host.append(placeholder);
    placeholders.set(host, placeholder);
  };

  const mount = (slide: NonNullable<PhotoSwipe["currSlide"]>) => {
    const { content } = slide;
    const host = content.element;
    if (content.type !== "dom" || !host) return;
    if (!host.parentNode) slide.container.append(host);
    if (teardowns.has(host) || !host.isConnected) return;
    if (slide.isActive && pswp.opener.isOpening) {
      const placeholderSrc: GallerySlideData["placeholderSrc"] = content.data.placeholderSrc;
      const snapshot: GallerySlideData["snapshot"] = content.data.snapshot;
      return showPlaceholder(host, { placeholderSrc, snapshot });
    }

    const mountSlide: GalleryImage["mountSlide"] = content.data.mountSlide;
    teardowns.set(host, mountSlide?.(host) ?? (() => undefined));
    placeholders.get(host)?.remove();
    placeholders.delete(host);
  };

  pswp.on("afterSetContent", ({ slide }) => mount(slide));
  pswp.on("openingAnimationEnd", () => {
    if (pswp.currSlide) mount(pswp.currSlide);
  });
  pswp.on("contentResize", ({ content, width }) => {
    const slideWidth = content.data.width;
    if (content.type !== "dom" || !(content.element && slideWidth)) return;
    content.element.style.setProperty("--pswp-dom-scale", String(width / slideWidth));
  });
  pswp.on("contentDestroy", ({ content }) => {
    if (content.type === "dom" && content.element) dispose(content.element);
  });
  pswp.on("destroy", disposeAll);
  pswp.addFilter("isContentZoomable", (zoomable, content) => zoomable && content.type !== "dom");
  pswp.addFilter("useContentPlaceholder", (use, content) => use || content.type === "dom");

  return {
    refresh: (index: number) => {
      const content = pswp.contentLoader.getContentByIndex(index);
      if (content?.type === "dom") content.destroy();
      pswp.refreshSlideContent(index);
    },
    dispose: disposeAll,
  };
};

export const revealSlideImage = ({ pswp, index, image, data }: RevealSlideImageOptions) => {
  const content = pswp.contentLoader.getContentByIndex(index);
  const previous = content?.element;
  if (!(content && previous instanceof HTMLImageElement)) return pswp.refreshSlideContent(index);

  image.className = "pswp__img image-gallery-reveal";
  image.alt = previous.alt;
  image.style.width = previous.style.width;
  image.style.height = previous.style.height;
  content.data = data;
  content.element = image;
  if (!previous.parentNode) return;

  previous.after(image);
  image.addEventListener(
    "animationend",
    () => {
      previous.remove();
      image.classList.remove("image-gallery-reveal");
    },
    { once: true },
  );
};

export const revealWhenDecoded = ({ pswp, index, data, current }: RevealWhenDecodedOptions) => {
  const { src } = data;
  if (!src) return;

  Effect.runFork(
    decodeGalleryImage(src).pipe(
      Effect.tap((image) =>
        Effect.sync(() => {
          if (current()) revealSlideImage({ pswp, index, image, data });
        }),
      ),
    ),
  );
};

interface CropAnchor {
  x: number;
  y: number;
}

interface CoverBoundsOptions {
  element: HTMLElement;
  width: number;
  height: number;
  anchor: CropAnchor;
}

const DOCUMENT_ANCHOR: CropAnchor = { x: 0.5, y: 0 };

const COVER_ASPECT_TOLERANCE = 0.01;

const shift = (free: number, fraction: number) => free * fraction || 0;

const anchorFraction = (value: string | undefined) =>
  value?.endsWith("%") ? Number.parseFloat(value) / 100 : 0.5;

const coverAnchor = (element: HTMLElement, aspect: number) => {
  if (!(element instanceof HTMLImageElement)) return undefined;

  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const cropped =
    style.objectFit === "cover" &&
    rect.height > 0 &&
    Math.abs(rect.width / rect.height - aspect) / aspect > COVER_ASPECT_TOLERANCE;
  if (!cropped) return undefined;

  const [x, y] = style.objectPosition.split(" ");
  return { x: anchorFraction(x), y: anchorFraction(y) };
};

const coverBounds = ({ element, width, height, anchor }: CoverBoundsOptions) => {
  const rect = element.getBoundingClientRect();
  const fill = Math.max(rect.width / width, rect.height / height);
  const offsetX = shift(rect.width - width * fill, anchor.x);
  const offsetY = shift(rect.height - height * fill, anchor.y);

  return {
    x: rect.left + offsetX,
    y: rect.top + offsetY,
    w: width * fill,
    innerRect: { x: offsetX, y: offsetY, w: rect.width, h: rect.height },
  };
};

export const thumbCrop = (
  element: HTMLElement,
  data: Pick<SlideData, "width" | "height" | "thumbCropped">,
) => {
  const { width, height, thumbCropped } = data;
  if (!(width && height)) return undefined;

  const anchor = thumbCropped ? DOCUMENT_ANCHOR : coverAnchor(element, width / height);
  return anchor && coverBounds({ element, width, height, anchor });
};

export const bindCroppedThumbBounds = ({ pswp, thumbnail }: CroppedThumbBoundsOptions) => {
  pswp.on("thumbBounds", (event) => {
    const element = thumbnail(event.index);
    const crop = element && thumbCrop(element, event.itemData);
    if (crop) Object.assign(event, { thumbBounds: { x: crop.x, y: crop.y, w: crop.w } });
  });
};
