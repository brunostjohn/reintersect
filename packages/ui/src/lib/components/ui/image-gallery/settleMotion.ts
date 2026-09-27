import type PhotoSwipe from "photoswipe";
import { GALLERY_SETTLE_EASING } from "./viewerOptions.ts";

export interface SettleMotionOptions {
  pswp: PhotoSwipe;
  opener: HTMLElement;
}

const SETTLE_FROM = "scale(0.96)";

const SETTLE_TO = "scale(1)";

const SETTLE_AWAY = "scale(0.97)";

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

const durationOf = (value: number | false | undefined) =>
  value === false || value === undefined ? 0 : value;

export const bindSettleMotion = ({ pswp, opener }: SettleMotionOptions) => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const animations = new Set<Animation>();
  const pending = new Set<() => void>();
  const cancel = () => {
    for (const stop of pending) stop();
    pending.clear();
    for (const animation of animations) animation.cancel();
    animations.clear();
  };
  const afterPhotoSwipeStarts = (start: () => void) => {
    const timer = setTimeout(() => {
      const frame = requestAnimationFrame(start);
      pending.add(() => cancelAnimationFrame(frame));
    }, 0);
    pending.add(() => clearTimeout(timer));
  };
  const settle = (scrollWrap: HTMLElement, transform: string, duration: number) => {
    animations.add(
      scrollWrap.animate([{ transform }], {
        duration,
        easing: GALLERY_SETTLE_EASING,
        fill: "forwards",
      }),
    );
  };

  pswp.on("openingAnimationStart", () => {
    const { scrollWrap, element } = pswp;
    if (!(scrollWrap && element)) return;

    const origin = opener.getBoundingClientRect();
    const root = element.getBoundingClientRect();
    const x = clamp(origin.left + origin.width / 2 - root.left, root.width);
    const y = clamp(origin.top + origin.height / 2 - root.top, root.height);
    // i18n-ignore: CSS transform origin
    scrollWrap.style.transformOrigin = `${x}px ${y}px`;
    scrollWrap.style.transform = SETTLE_FROM;
    afterPhotoSwipeStarts(() =>
      settle(scrollWrap, SETTLE_TO, durationOf(pswp.options.showAnimationDuration)),
    );
  });
  pswp.on("openingAnimationEnd", () => {
    cancel();
    pswp.scrollWrap?.style.removeProperty("transform");
  });
  pswp.on("closingAnimationStart", () => {
    const { scrollWrap } = pswp;
    if (!scrollWrap) return;

    cancel();
    settle(scrollWrap, SETTLE_AWAY, durationOf(pswp.options.hideAnimationDuration));
  });
  pswp.on("destroy", () => {
    cancel();
    pswp.scrollWrap?.style.removeProperty("transform");
    pswp.scrollWrap?.style.removeProperty("transform-origin");
  });
};
