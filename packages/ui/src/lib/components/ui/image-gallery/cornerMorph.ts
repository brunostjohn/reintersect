import type PhotoSwipe from "photoswipe";
import type { Bounds } from "photoswipe";
import type { MorphContext, Slide } from "./cornerWindow.ts";
import { Effect } from "effect";
import { cornerLayers, morphCrop, whenTransformStarts } from "./cornerWindow.ts";
import { thumbCrop } from "./slideContent.ts";

interface PreparedMorph {
  slide: Slide;
  thumb: HTMLElement;
  arm?: (() => void) | undefined;
}

interface HideSnapshotOptions {
  thumb: HTMLElement;
  presented: Effect.Effect<void>;
  track: MorphContext["track"];
}

export interface CornerMorphOptions {
  pswp: PhotoSwipe;
  thumbnail: (index: number) => HTMLElement | undefined;
}

const CORNER_TOLERANCE = 1;

const CORNERS = [
  { radius: "border-top-left-radius", x: "left", y: "top" },
  { radius: "border-top-right-radius", x: "right", y: "top" },
  { radius: "border-bottom-right-radius", x: "right", y: "bottom" },
  { radius: "border-bottom-left-radius", x: "left", y: "bottom" },
] as const;

const pixels = (style: CSSStyleDeclaration, property: string) =>
  Number.parseFloat(style.getPropertyValue(property)) || 0;

const clipsOverflow = (style: CSSStyleDeclaration) =>
  [style.overflowX, style.overflowY].some((value) => value === "hidden" || value === "clip");

const roundedClip = (element: HTMLElement | null, thumb: HTMLElement): HTMLElement | undefined => {
  if (!element) return undefined;

  const style = getComputedStyle(element);
  const rounded = CORNERS.some((corner) => pixels(style, corner.radius) > 0);
  if (rounded && (element === thumb || clipsOverflow(style))) return element;

  return roundedClip(element.parentElement, thumb);
};

export const thumbCornerRadii = (thumb: HTMLElement) => {
  const clip = roundedClip(thumb, thumb);
  if (!clip) return CORNERS.map(() => 0);

  const style = getComputedStyle(clip);
  const outer = clip.getBoundingClientRect();
  const border = Math.max(
    pixels(style, "border-top-width"),
    pixels(style, "border-right-width"),
    pixels(style, "border-bottom-width"),
    pixels(style, "border-left-width"),
  );
  const box = {
    left: outer.left + pixels(style, "border-left-width"),
    right: outer.right - pixels(style, "border-right-width"),
    top: outer.top + pixels(style, "border-top-width"),
    bottom: outer.bottom - pixels(style, "border-bottom-width"),
  };
  const rect = thumb.getBoundingClientRect();
  const inset = clip === thumb ? 0 : border;

  return CORNERS.map((corner) => {
    const coincides =
      Math.abs(rect[corner.x] - box[corner.x]) <= CORNER_TOLERANCE &&
      Math.abs(rect[corner.y] - box[corner.y]) <= CORNER_TOLERANCE;
    return coincides ? Math.max(0, pixels(style, corner.radius) - inset) : 0;
  });
};

export const cardSnapshot = (thumb: HTMLElement) => {
  if (thumb instanceof HTMLImageElement) return thumb;

  const child = thumb.firstElementChild;
  return child instanceof HTMLElement ? child : undefined;
};

const uniformRadius = (radii: readonly number[], scale: number) =>
  radii.map((radius) => `${radius / scale}px`).join(" ");

const morphImage = (context: MorphContext) => {
  const { pswp, slide, bounds, radii, opening, duration, track } = context;
  const displayedWidth = slide.width * slide.zoomLevels.initial;
  const card = uniformRadius(radii, displayedWidth > 0 ? bounds.w / displayedWidth : 1);
  const targets = [slide.content.element, slide.content.placeholder?.element].filter(
    (element): element is HTMLImageElement | HTMLDivElement => element instanceof HTMLElement,
  );

  for (const target of targets) target.style.borderRadius = opening ? card : "0px";
  track(() => {
    for (const target of targets) Object.assign(target.style, { borderRadius: "", transition: "" });
  });
  return () =>
    whenTransformStarts(
      slide.container,
      () => {
        for (const target of targets) {
          // i18n-ignore: CSS transition value
          target.style.transition = `border-radius ${duration}ms ${pswp.options.easing}`;
          target.style.borderRadius = opening ? "0px" : card;
        }
      },
      track,
    );
};

const nextFrame = Effect.async<void>((resume) => {
  const frame = requestAnimationFrame(() => resume(Effect.void));
  return Effect.sync(() => cancelAnimationFrame(frame));
});

const hideSnapshot = ({ thumb, presented, track }: HideSnapshotOptions) => {
  const snapshot = cardSnapshot(thumb);
  if (!snapshot) return;

  const cancel = Effect.runCallback(
    presented.pipe(
      Effect.andThen(Effect.sync(() => snapshot.style.setProperty("visibility", "hidden"))),
    ),
  );
  track(() => {
    cancel();
    snapshot.style.removeProperty("visibility");
  });
};

const placeholderPresented = (slide: Slide) => {
  const placeholder = slide.content.placeholder?.element;
  const decoded =
    placeholder instanceof HTMLImageElement
      ? Effect.tryPromise(() => placeholder.decode()).pipe(Effect.ignore)
      : Effect.void;

  return decoded.pipe(Effect.andThen(nextFrame), Effect.andThen(nextFrame));
};

const morphContext = ({
  pswp,
  slide,
  bounds,
  radii,
  opening,
  track,
}: Omit<MorphContext, "bounds" | "duration"> & { bounds: Bounds | undefined }) => {
  const duration = opening
    ? pswp.options.showAnimationDuration
    : pswp.options.hideAnimationDuration;
  const zooms = slide.content.isImageContent() || slide.content.type === "dom";
  if (pswp.options.showHideAnimationType !== "zoom" || !(bounds && duration && zooms)) return;
  if (!bounds.innerRect && radii.every((radius) => radius === 0)) return;

  return { pswp, slide, bounds, radii, opening, duration, track } satisfies MorphContext;
};

export const bindCornerMorph = ({ pswp, thumbnail }: CornerMorphOptions) => {
  const cleanups = new Set<() => void>();
  const opening: { prepared?: PreparedMorph } = {};
  const track = (cleanup: () => void) => {
    cleanups.add(cleanup);
  };
  const clear = () => {
    for (const cleanup of cleanups) cleanup();
    cleanups.clear();
    opening.prepared = undefined;
  };

  const prepare = (slide: Slide, forOpening: boolean) => {
    const thumb = thumbnail(slide.index);
    if (!thumb) return undefined;

    const bounds = thumbCrop(thumb, slide.data) ?? pswp.getThumbBounds();
    const radii = thumbCornerRadii(thumb);
    const context = morphContext({ pswp, slide, bounds, radii, opening: forOpening, track });
    if (!context) return { slide, thumb };

    const arm = context.bounds.innerRect
      ? morphCrop(context, context.bounds.innerRect)
      : morphImage(context);
    return { slide, thumb, arm };
  };

  const startOpening = () => {
    const slide = pswp.currSlide;
    if (!slide) return;

    const prepared = opening.prepared?.slide === slide ? opening.prepared : undefined;
    if (!prepared) clear();
    const morph = prepared ?? prepare(slide, true);
    if (!morph) return;

    morph.arm?.();
    if (pswp.options.showHideAnimationType === "zoom")
      hideSnapshot({ thumb: morph.thumb, presented: placeholderPresented(slide), track });
  };

  const startClosing = () => {
    clear();
    const slide = pswp.currSlide;
    const morph = slide && prepare(slide, false);
    if (!morph) return;

    if (pswp.options.showHideAnimationType === "zoom")
      hideSnapshot({ thumb: morph.thumb, presented: Effect.void, track });
    morph.arm?.();
  };

  pswp.on("afterSetContent", ({ slide }) => {
    if (slide.holderElement) cornerLayers(slide.holderElement, slide.container);
    if (!(slide.isActive && pswp.opener.isOpening)) return;

    clear();
    opening.prepared = prepare(slide, true);
  });
  pswp.on("openingAnimationStart", startOpening);
  pswp.on("closingAnimationStart", startClosing);
  pswp.on("openingAnimationEnd", clear);
  pswp.on("destroy", clear);
};
