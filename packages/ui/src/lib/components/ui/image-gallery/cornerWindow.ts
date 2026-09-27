import type PhotoSwipe from "photoswipe";
import type { Bounds } from "photoswipe";
import { easingProgress } from "./easing.ts";

export type Slide = NonNullable<PhotoSwipe["currSlide"]>;

export interface MorphContext {
  pswp: PhotoSwipe;
  slide: Slide;
  bounds: Bounds;
  radii: readonly number[];
  opening: boolean;
  duration: number;
  track: (cleanup: () => void) => void;
}

interface CornerLayers {
  cornerWindow: HTMLDivElement;
  content: HTMLDivElement;
}

interface CropGeometry {
  scale: { x: number; y: number };
  viewportHeight: number;
  cardTop: number;
  settledBottom: number;
}

const COUNTER_SCALE_SAMPLES = 48;

const LAYER_STYLE = {
  position: "absolute",
  top: "0",
  left: "0",
  width: "100%",
  height: "100%",
  transformOrigin: "0 0",
  willChange: "transform",
  pointerEvents: "none",
};

const RESTING_WINDOW = { transform: "", scale: "", borderRadius: "", transition: "" };

const layers = new WeakMap<HTMLElement, CornerLayers>();

const createLayers = (holder: HTMLElement) => {
  const cornerWindow = document.createElement("div");
  const content = document.createElement("div");
  cornerWindow.className = "pswp-corner-window";
  content.className = "pswp-corner-content";
  Object.assign(cornerWindow.style, LAYER_STYLE, { overflow: "hidden" });
  Object.assign(content.style, LAYER_STYLE);
  cornerWindow.append(content);
  holder.append(cornerWindow);
  const created = { cornerWindow, content };
  layers.set(holder, created);
  return created;
};

export const cornerLayers = (holder: HTMLElement, zoomWrap: HTMLElement) => {
  const known = layers.get(holder) ?? createLayers(holder);
  zoomWrap.style.pointerEvents = "auto";
  if (zoomWrap.parentElement !== known.content) known.content.append(zoomWrap);

  return known;
};

export const whenTransformStarts = (
  watched: HTMLElement,
  start: () => void,
  track: MorphContext["track"],
) => {
  const startTransform = watched.style.transform;
  const observer = new MutationObserver(() => {
    if (watched.style.transform === startTransform) return;

    observer.disconnect();
    start();
  });
  observer.observe(watched, { attributes: true, attributeFilter: ["style"] });
  track(() => observer.disconnect());
};

const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;

const ellipticalRadius = (radii: readonly number[], scale: CropGeometry["scale"]) =>
  `${radii.map((radius) => `${radius / scale.x}px`).join(" ")} / ${radii
    .map((radius) => `${radius / scale.y}px`)
    .join(" ")}`;

const settledBottom = (slide: Slide, opening: boolean) => {
  if (!opening) return slide.pan.y + slide.height * slide.currZoomLevel;

  slide.bounds.update(slide.zoomLevels.initial);
  return slide.bounds.center.y + slide.height * slide.zoomLevels.initial;
};

const cropSamples = (geometry: CropGeometry, opening: boolean, easing: string) => {
  const progress = easingProgress(easing);

  return Array.from({ length: COUNTER_SCALE_SAMPLES + 1 }, (_, sample) => {
    const offset = sample / COUNTER_SCALE_SAMPLES;
    const eased = progress(offset);
    const openness = opening ? eased : 1 - eased;
    const holderTop = geometry.cardTop * (1 - openness);
    const y = Math.min(
      lerp(geometry.scale.y, 1, openness),
      (geometry.settledBottom - holderTop) / geometry.viewportHeight,
    );
    return { offset, x: lerp(geometry.scale.x, 1, openness), y };
  });
};

export const morphCrop = (context: MorphContext, innerRect: NonNullable<Bounds["innerRect"]>) => {
  const { pswp, slide, bounds, radii, opening, duration, track } = context;
  const holder = slide.holderElement;
  const { x: viewportWidth, y: viewportHeight } = pswp.viewportSize;
  if (!(holder && viewportWidth > 0 && viewportHeight > 0)) return;

  const { easing } = pswp.options;
  const geometry = {
    scale: { x: innerRect.w / viewportWidth, y: innerRect.h / viewportHeight },
    viewportHeight,
    cardTop: bounds.y - innerRect.y,
    settledBottom: settledBottom(slide, opening),
  };
  const samples = cropSamples(geometry, opening, easing);
  const [first] = samples;
  if (!first) return;

  const card = {
    transform: `scale(${geometry.scale.x}, 1)`,
    borderRadius: ellipticalRadius(radii, geometry.scale),
  };
  const open = { transform: "none", borderRadius: "0px" };
  const { cornerWindow, content } = cornerLayers(holder, slide.container);
  Object.assign(cornerWindow.style, opening ? card : open, { scale: `1 ${first.y}` });
  content.style.transform = `scale(${1 / first.x}, ${1 / first.y})`;
  track(() => {
    Object.assign(cornerWindow.style, RESTING_WINDOW);
    content.style.transform = "";
  });

  return () =>
    whenTransformStarts(
      holder,
      () => {
        const timing = {
          duration,
          easing: "linear",
          fill: "forwards",
        } satisfies KeyframeAnimationOptions;
        // i18n-ignore: CSS transition value
        cornerWindow.style.transition = `transform ${duration}ms ${easing}, border-radius ${duration}ms ${easing}`;
        Object.assign(cornerWindow.style, opening ? open : card);
        const animations = [
          cornerWindow.animate?.(
            samples.map(({ offset, y }) => ({ offset, scale: `1 ${y}` })),
            timing,
          ),
          content.animate?.(
            samples.map(({ offset, x, y }) => ({ offset, transform: `scale(${1 / x}, ${1 / y})` })),
            timing,
          ),
        ];
        for (const animation of animations) if (animation) track(() => animation.cancel());
      },
      track,
    );
};
