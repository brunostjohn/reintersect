import type { GalleryImage, GalleryItem } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Equivalence, HashMap, Option } from "effect";
import { hasImageDimensions } from "./dimensions.ts";
import { galleryPlaceholder } from "./placeholder.ts";

export interface GallerySlideData {
  type?: "dom";
  html?: string;
  src?: string;
  msrc?: string;
  width?: number;
  height?: number;
  alt?: string;
  thumbCropped?: boolean;
  mountSlide?: GalleryImage["mountSlide"];
  placeholderSrc?: string;
  snapshot?: Element;
}

const ASPECT_TOLERANCE = 0.005;

const mountPendingPage = (host: HTMLElement) => {
  const page = document.createElement("div");
  page.className = "image-gallery-pending-page";
  host.append(page);
  return () => page.remove();
};

const documentSlide = (image: GalleryItem): GallerySlideData => {
  const placeholder = image.placeholderSrc ?? image.thumbnailSrc;
  const page = { width: image.width, height: image.height, alt: image.alt, thumbCropped: true };
  if (image.src) return { ...page, src: image.src, msrc: placeholder };
  if (placeholder) return { ...page, src: placeholder, msrc: placeholder };

  return { ...page, type: "dom", mountSlide: mountPendingPage };
};

export const gallerySlide = (image: GalleryItem): GallerySlideData => {
  if (image.failed)
    return {
      // i18n-ignore: PhotoSwipe slide markup around catalog text
      html: `<div class="pswp__error-msg" role="status">${m.ui_gallery_could_not_load_image()}</div>`,
    };
  if (image.content === "dom")
    return {
      type: "dom",
      width: image.width,
      height: image.height,
      mountSlide: image.mountSlide,
      alt: image.alt,
      thumbCropped: image.document !== undefined,
      placeholderSrc: image.placeholderSrc ?? image.thumbnailSrc,
      snapshot:
        image.element.querySelector("[data-gallery-snapshot]")?.firstElementChild ?? undefined,
    };
  if (image.document) return documentSlide(image);
  if (image.src === "" || !hasImageDimensions(image)) return { html: "" };

  return {
    src: image.src,
    msrc: galleryPlaceholder(image),
    width: image.width,
    height: image.height,
    alt: image.alt,
  };
};

const slideAspect = ({ width, height }: GallerySlideData) => (width && height ? width / height : 0);

const sameAspect = (left: GallerySlideData, right: GallerySlideData) =>
  Math.abs(slideAspect(left) - slideAspect(right)) <= ASPECT_TOLERANCE;

const slideViewEquivalence = Equivalence.mapInput(
  Equivalence.struct({
    type: Equivalence.strict<string | undefined>(),
    html: Equivalence.strict<string | undefined>(),
    src: Equivalence.strict<string | undefined>(),
    mounted: Equivalence.boolean,
  }),
  (slide: GallerySlideData) => ({
    type: slide.type,
    html: slide.html,
    src: slide.src,
    mounted: slide.mountSlide !== undefined,
  }),
);

export const sameSlideView = (left: GallerySlideData, right: GallerySlideData) =>
  slideViewEquivalence(left, right) && sameAspect(left, right);

export const revealsPlaceholder = (previous: GallerySlideData, next: GallerySlideData) =>
  previous.type === undefined &&
  next.type === undefined &&
  previous.src !== undefined &&
  previous.src === previous.msrc &&
  next.src !== undefined &&
  next.src !== previous.src &&
  sameAspect(previous, next);

export const reconcileGalleryImages = (
  next: readonly GalleryItem[],
  previous: readonly GalleryItem[],
) => {
  const previousByKey = HashMap.fromIterable(previous.map((item) => [item.key, item] as const));

  return next.map((image) => {
    const known = Option.getOrUndefined(HashMap.get(previousByKey, image.key));
    if (hasImageDimensions(image) || !known || known.src !== image.src) return image;

    return { ...image, width: known.width, height: known.height, failed: known.failed };
  });
};

const gallerySlideEquivalence = Equivalence.mapInput(
  Equivalence.struct({
    key: Equivalence.string,
    src: Equivalence.string,
    thumbnailSrc: Equivalence.strict<string | undefined>(),
    placeholderSrc: Equivalence.strict<string | undefined>(),
    revision: Equivalence.strict<string | undefined>(),
    blurhash: Equivalence.strict<string | null | undefined>(),
    width: Equivalence.number,
    height: Equivalence.number,
    alt: Equivalence.string,
    failed: Equivalence.strict<boolean | undefined>(),
  }),
  (image: GalleryItem) => ({
    key: image.key,
    src: image.src,
    thumbnailSrc: image.thumbnailSrc,
    placeholderSrc: image.placeholderSrc,
    revision: image.revision,
    blurhash: image.blurhash,
    width: image.width,
    height: image.height,
    alt: image.alt,
    failed: image.failed,
  }),
);
export const sameGallerySlide = (left: GalleryItem | undefined, right: GalleryItem | undefined) =>
  left === right ||
  (left !== undefined && right !== undefined && gallerySlideEquivalence(left, right));
