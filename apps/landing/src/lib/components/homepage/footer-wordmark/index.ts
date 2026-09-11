import type { OrnamentEngagement } from "$lib/components/homepage/feature-types";
import type { TouchGesturePoint } from "$lib/components/homepage/types";
import type { WordmarkController } from "./types";
import { createTouchGesture } from "$lib/components/homepage/touch-gesture";
import {
  projectPointer,
  smoothTowards,
  WORDMARK_DRAW_THRESHOLD,
  WORDMARK_VIEW_BOX,
  wordmarkCentre,
} from "./geometry";

interface FooterWordmarkOptions {
  band: HTMLElement;
  svg: SVGSVGElement;
  spotlight: SVGRadialGradientElement;
  onEngage?: (engagement: OrnamentEngagement) => void;
}

export const createFooterWordmark = ({
  band,
  svg,
  spotlight,
  onEngage,
}: FooterWordmarkOptions): WordmarkController => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const runtime = {
    destroyed: false,
    suspended: false,
    hovering: false,
    touching: false,
    frame: 0,
    previousTime: 0,
    pointer: wordmarkCentre(WORDMARK_VIEW_BOX),
    target: wordmarkCentre(WORDMARK_VIEW_BOX),
    observer: null as IntersectionObserver | null,
  };

  const canRun = () =>
    !(runtime.destroyed || runtime.suspended) && runtime.hovering && !document.hidden;

  const paintSpotlight = () => {
    spotlight.setAttribute("cx", runtime.pointer.x.toFixed(2));
    spotlight.setAttribute("cy", runtime.pointer.y.toFixed(2));
  };

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    runtime.frame = 0;
    runtime.previousTime = 0;
  };

  const tick = (time: number) => {
    runtime.frame = 0;
    if (!canRun()) return;

    const deltaMs = runtime.previousTime ? time - runtime.previousTime : 0;
    runtime.previousTime = time;
    const { point, settled } = smoothTowards({
      current: runtime.pointer,
      target: runtime.target,
      deltaMs,
    });
    runtime.pointer = point;
    paintSpotlight();

    if (settled) {
      runtime.previousTime = 0;
      return;
    }

    runtime.frame = requestAnimationFrame(tick);
  };

  const requestFrame = () => {
    if (!canRun() || runtime.frame) return;
    runtime.frame = requestAnimationFrame(tick);
  };

  const finishDraw = () => {
    runtime.observer?.disconnect();
    runtime.observer = null;
  };

  const handleIntersection: IntersectionObserverCallback = ([entry]) => {
    const reached =
      entry?.isIntersecting === true && entry.intersectionRatio >= WORDMARK_DRAW_THRESHOLD;
    if (!reached) return;

    band.dataset.draw = "drawn";
    finishDraw();
  };

  const acceptsPointer = (event: PointerEvent) =>
    finePointer.matches && event.pointerType === "mouse";

  const projectPoint = ({ clientX, clientY }: TouchGesturePoint) =>
    projectPointer({
      clientX,
      clientY,
      rect: svg.getBoundingClientRect(),
      viewBox: WORDMARK_VIEW_BOX,
    });

  const revealAt = (point: TouchGesturePoint) => {
    runtime.hovering = true;
    runtime.target = projectPoint(point);
    runtime.pointer = runtime.target;
    paintSpotlight();
    band.dataset.reveal = "on";
  };

  const followTarget = () => {
    if (reducedMotion.matches) {
      runtime.pointer = runtime.target;
      paintSpotlight();
      return;
    }

    requestFrame();
  };

  const handlePointerEnter = (event: PointerEvent) => {
    if (!acceptsPointer(event)) return;

    revealAt(event);
    onEngage?.({ gesture: "hover", pointer: "mouse" });
  };

  const handlePointerMove = (event: PointerEvent) => {
    if (!(runtime.hovering && acceptsPointer(event))) return;

    runtime.target = projectPoint(event);
    followTarget();
  };

  const handlePointerLeave = () => {
    if (runtime.touching) return;

    runtime.hovering = false;
    delete band.dataset.reveal;
    cancelFrame();
  };

  const handleVisibility = () => {
    if (document.hidden) cancelFrame();
    else requestFrame();
  };

  const handleMotionPreference = () => {
    if (!reducedMotion.matches) return;
    if (band.dataset.draw === "armed") band.dataset.draw = "drawn";

    finishDraw();
    cancelFrame();
    runtime.pointer = runtime.target;
    if (runtime.hovering) paintSpotlight();
  };

  const touchGesture = createTouchGesture({
    element: band,
    enabled: () => !(runtime.destroyed || runtime.suspended || document.hidden),
    onEngage: (point) => {
      runtime.touching = true;
      revealAt(point);
    },
    onMove: (point) => {
      runtime.target = projectPoint(point);
      followTarget();
    },
    onRelease: ({ tap, pointerType }) => {
      runtime.touching = false;
      handlePointerLeave();
      onEngage?.({ gesture: tap ? "tap" : "drag", pointer: pointerType });
    },
  });

  if (!reducedMotion.matches) {
    runtime.observer = new IntersectionObserver(handleIntersection, {
      threshold: WORDMARK_DRAW_THRESHOLD,
    });
    runtime.observer.observe(band);
  }

  document.addEventListener("visibilitychange", handleVisibility);
  reducedMotion.addEventListener("change", handleMotionPreference);
  band.addEventListener("pointerenter", handlePointerEnter);
  band.addEventListener("pointermove", handlePointerMove);
  band.addEventListener("pointerleave", handlePointerLeave);

  return {
    setSuspended: (suspended) => {
      runtime.suspended = suspended;
      if (suspended) cancelFrame();
      else requestFrame();
    },
    destroy: () => {
      runtime.destroyed = true;
      cancelFrame();
      finishDraw();
      touchGesture.destroy();
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotion.removeEventListener("change", handleMotionPreference);
      band.removeEventListener("pointerenter", handlePointerEnter);
      band.removeEventListener("pointermove", handlePointerMove);
      band.removeEventListener("pointerleave", handlePointerLeave);
    },
  };
};
