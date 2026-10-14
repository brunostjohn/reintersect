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

interface CropRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface CropGeometry {
  card: CropRect;
  settled: CropRect;
  viewport: { x: number; y: number };
  radii: readonly number[];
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

const RESTING_WINDOW = { transform: "", borderRadius: "" };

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

const ellipticalRadius = (radii: readonly number[], scale: { x: number; y: number }) =>
  `${radii.map((radius) => `${radius / scale.x}px`).join(" ")} / ${radii
    .map((radius) => `${radius / scale.y}px`)
    .join(" ")}`;

const settledRect = (slide: Slide, opening: boolean) => {
  if (!opening)
    return {
      left: slide.pan.x,
      top: slide.pan.y,
      width: slide.width * slide.currZoomLevel,
      height: slide.height * slide.currZoomLevel,
    };

  slide.bounds.update(slide.zoomLevels.initial);
  return {
    left: slide.bounds.center.x,
    top: slide.bounds.center.y,
    width: slide.width * slide.zoomLevels.initial,
    height: slide.height * slide.zoomLevels.initial,
  };
};

const cropFrame = ({ card, settled, viewport, radii }: CropGeometry, openness: number) => {
  const scale = {
    x: lerp(card.width, settled.width, openness) / viewport.x,
    y: lerp(card.height, settled.height, openness) / viewport.y,
  };
  const x = lerp(card.left, settled.left, openness);
  const y = lerp(card.top, settled.top, openness);
  const radius = radii.map((corner) => corner * (1 - openness));

  return {
    window: { transform: `translate(${x}px, ${y}px) scale(${scale.x}, ${scale.y})` },
    corners: { borderRadius: ellipticalRadius(radius, scale) },
    content: { transform: `scale(${1 / scale.x}, ${1 / scale.y}) translate(${-x}px, ${-y}px)` },
  };
};

const cropSamples = (geometry: CropGeometry, opening: boolean, easing: string) => {
  const progress = easingProgress(easing);

  return Array.from({ length: COUNTER_SCALE_SAMPLES + 1 }, (_, sample) => {
    const offset = sample / COUNTER_SCALE_SAMPLES;
    const eased = progress(offset);
    return { offset, ...cropFrame(geometry, opening ? eased : 1 - eased) };
  });
};

export const morphCrop = (context: MorphContext, innerRect: NonNullable<Bounds["innerRect"]>) => {
  const { pswp, slide, bounds, radii, opening, duration, track } = context;
  const holder = slide.holderElement;
  const { x: viewportWidth, y: viewportHeight } = pswp.viewportSize;
  if (!(holder && viewportWidth > 0 && viewportHeight > 0)) return;

  const geometry = {
    card: {
      left: bounds.x - innerRect.x,
      top: bounds.y - innerRect.y,
      width: innerRect.w,
      height: innerRect.h,
    },
    settled: settledRect(slide, opening),
    viewport: { x: viewportWidth, y: viewportHeight },
    radii,
  };
  const samples = cropSamples(geometry, opening, pswp.options.easing);
  const [first] = samples;
  if (!first) return;

  const { cornerWindow, content } = cornerLayers(holder, slide.container);
  Object.assign(cornerWindow.style, first.window, first.corners);
  Object.assign(content.style, first.content);
  track(() => {
    Object.assign(cornerWindow.style, RESTING_WINDOW);
    content.style.transform = "";
  });

  return () =>
    whenTransformStarts(
      slide.container,
      () => {
        const timing = {
          duration,
          easing: "linear",
          fill: "forwards",
        } satisfies KeyframeAnimationOptions;
        const animations = [
          cornerWindow.animate?.(
            samples.map(({ offset, window }) => ({ offset, ...window })),
            timing,
          ),
          content.animate?.(
            samples.map(({ offset, content: frame }) => ({ offset, ...frame })),
            timing,
          ),
          cornerWindow.animate?.(
            samples.map(({ offset, corners }) => ({ offset, ...corners })),
            timing,
          ),
        ];
        for (const animation of animations) if (animation) track(() => animation.cancel());
      },
      track,
    );
};
