import type { GalleryItem } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Equivalence, HashMap, Option } from "effect";
import { hasImageDimensions } from "./dimensions.ts";
import { galleryPlaceholder } from "./placeholder.ts";

export const gallerySlide = (image: GalleryItem) => {
  if (image.failed)
    return {
      // i18n-ignore: PhotoSwipe slide markup around catalog text
      html: `<div class="pswp__error-msg" role="status">${m.ui_gallery_could_not_load_image()}</div>`,
    };
  if (!hasImageDimensions(image))
    return {
      // i18n-ignore: PhotoSwipe slide markup around catalog text
      html: `<div class="pswp__error-msg" role="status">${m.ui_gallery_loading_image()}</div>`,
    };

  return {
    src: image.src,
    msrc: galleryPlaceholder(image),
    width: image.width,
    height: image.height,
    alt: image.alt,
  };
};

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
    blurhash: Equivalence.strict<string | null | undefined>(),
    width: Equivalence.number,
    height: Equivalence.number,
    alt: Equivalence.string,
    failed: Equivalence.strict<boolean | undefined>(),
  }),
  (image: GalleryItem) => ({
    key: image.key,
    src: image.src,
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
