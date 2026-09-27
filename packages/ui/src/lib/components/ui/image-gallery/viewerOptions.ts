import type PhotoSwipe from "photoswipe";
import type { PhotoSwipeOptions, SlideData } from "photoswipe";
import type { GalleryMotion } from "./types.ts";
import { m } from "@reintersect/copy/messages";

export interface GalleryOptionsInput {
  container: HTMLElement;
  dataSource: SlideData[];
  index: number;
  loop: boolean;
  showCaption: boolean;
  motion: GalleryMotion;
}

export const GALLERY_EASING = "cubic-bezier(0.3, 0, 0, 1)";

export const GALLERY_SETTLE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

const REDUCED_MOTION_DURATION = 150;

export const galleryPadding = (showCaption: boolean) => ({
  top: 72,
  bottom: showCaption ? 128 : 88,
  left: 16,
  right: 16,
});

export const galleryOptions = ({
  container,
  dataSource,
  index,
  loop,
  showCaption,
  motion,
}: GalleryOptionsInput) =>
  ({
    appendToEl: container,
    dataSource,
    index,
    mainClass: "image-gallery",
    loop,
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
    bgOpacity: 1,
    preload: [1, 1],
    padding: galleryPadding(showCaption),
    errorMsg: m.ui_gallery_could_not_load_image(),
    showHideAnimationType: motion === "settle" ? "fade" : "zoom",
    showAnimationDuration: motion === "settle" ? 240 : 280,
    hideAnimationDuration: motion === "settle" ? 180 : 220,
    zoomAnimationDuration: 250,
    easing: motion === "settle" ? GALLERY_SETTLE_EASING : GALLERY_EASING,
  }) satisfies PhotoSwipeOptions;

export const softenReducedMotion = (pswp: PhotoSwipe) => {
  if (pswp.options.showHideAnimationType !== "none") return;

  pswp.options.showHideAnimationType = "fade";
  pswp.options.showAnimationDuration = REDUCED_MOTION_DURATION;
  pswp.options.hideAnimationDuration = REDUCED_MOTION_DURATION;
};
