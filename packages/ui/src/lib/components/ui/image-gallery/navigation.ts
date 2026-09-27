import type PhotoSwipe from "photoswipe";

export interface GalleryKeysOptions {
  pswp: PhotoSwipe;
  count: () => number;
  zoomed: () => boolean;
}

export interface VisibleSlideIndexOptions {
  pswp: PhotoSwipe;
  scroll: { x: number; dragging: boolean };
  count: number;
}

export const bindGalleryKeys = ({ pswp, count, zoomed }: GalleryKeysOptions) => {
  pswp.on("keydown", (event) => {
    const key = event.originalEvent;
    if (key.key === "Tab") event.preventDefault();
    if (count() !== 2 || zoomed() || key.altKey || key.ctrlKey || key.metaKey || key.shiftKey)
      return;
    if (key.key !== "ArrowLeft" && key.key !== "ArrowRight") return;

    event.preventDefault();
    key.preventDefault();
    pswp.goTo(1 - pswp.currIndex);
  });
};

export const visibleSlideIndex = ({ pswp, scroll, count }: VisibleSlideIndexOptions) => {
  const offset = scroll.dragging
    ? (pswp.mainScroll.getCurrSlideX() - scroll.x) / pswp.mainScroll.slideWidth
    : 0;
  const position = Math.round(pswp.potentialIndex + offset);

  return pswp.canLoop()
    ? ((position % count) + count) % count
    : Math.max(0, Math.min(count - 1, position));
};
