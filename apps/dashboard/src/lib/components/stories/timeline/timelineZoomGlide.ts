import { tick } from "svelte";
import { prefersReducedMotion } from "svelte/motion";

const GLIDE_ATTRIBUTE = "data-timeline-glide";

const GLIDE_SELECTOR = `[${GLIDE_ATTRIBUTE}]`;

const GLIDE_MS = 240;

const GLIDE_ANIMATION_ID = "timeline-zoom-glide";

const GLIDE_EASING = "cubic-bezier(0.77, 0, 0.175, 1)";

const ENTER_MS = 160;

const ENTER_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

const STILL_PX = 0.5;

interface GlideBox {
  readonly left: number;
  readonly width: number;
  readonly visible: boolean;
}

const glideElements = (surface: HTMLElement) => [
  ...surface.querySelectorAll<HTMLElement>(GLIDE_SELECTOR),
];

const overlaps = (rect: DOMRect, view: DOMRect) =>
  rect.right >= view.left &&
  rect.left <= view.right &&
  rect.bottom >= view.top &&
  rect.top <= view.bottom;

const boxOf = (element: HTMLElement, view: DOMRect) => {
  const rect = element.getBoundingClientRect();

  return { left: rect.left, width: rect.width, visible: overlaps(rect, view) };
};

const measure = (surface: HTMLElement) => {
  const view = surface.getBoundingClientRect();

  return new Map(glideElements(surface).map((element) => [element, boxOf(element, view)] as const));
};

const cancelGlide = (element: HTMLElement) => {
  for (const animation of element.getAnimations()) {
    if (animation.id === GLIDE_ANIMATION_ID) animation.cancel();
  }
};

const enter = (element: HTMLElement) => {
  element.animate([{ opacity: 0 }, { opacity: 1 }], {
    id: GLIDE_ANIMATION_ID,
    duration: ENTER_MS,
    easing: ENTER_EASING,
  });
};

const glide = (element: HTMLElement, from: GlideBox, to: GlideBox) => {
  const dx = from.left - to.left;
  const stretch = element.getAttribute(GLIDE_ATTRIBUTE) === "stretch" && to.width > 0;
  const scaleX = stretch ? from.width / to.width : 1;

  if (Math.abs(dx) < STILL_PX && Math.abs(from.width - to.width) < STILL_PX) return;

  element.animate(
    [
      // i18n-ignore: CSS translate value
      { translate: `${dx}px 0px`, scale: `${scaleX} 1` },
      { translate: "0px 0px", scale: "1 1" },
    ],
    { id: GLIDE_ANIMATION_ID, duration: GLIDE_MS, easing: GLIDE_EASING },
  );
};

const play = (surface: HTMLElement, before: ReadonlyMap<HTMLElement, GlideBox>) => {
  const view = surface.getBoundingClientRect();
  const elements = glideElements(surface);

  for (const element of elements) cancelGlide(element);

  for (const element of elements) {
    const to = boxOf(element, view);
    const from = before.get(element);

    if (from === undefined) {
      if (to.visible) enter(element);
    } else if (from.visible || to.visible) {
      glide(element, from, to);
    }
  }
};

export const glideTimelineZoom = (surface: HTMLElement | null, apply: () => void) => {
  if (surface === null || prefersReducedMotion.current) {
    apply();
    return;
  }

  const before = measure(surface);

  apply();
  void tick().then(() => play(surface, before));
};
