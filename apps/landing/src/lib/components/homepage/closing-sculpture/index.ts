import type { OrnamentEngagement } from "$lib/analytics/types";
import type { TouchGesturePoint } from "$lib/components/homepage/types";
import type { PebbleTransform, SculptureController, SculptureScene } from "./types";
import { createTouchGesture } from "$lib/components/homepage/touch-gesture";
import { SCULPTURE_DURATION_MS } from "./geometry";
import { observeSculptureScroll } from "./scroll-input";

const TOUCH_IMPULSE_SCALE = 100;

interface ClosingSculptureOptions {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  interactionRoot: HTMLElement;
  holdAssembly?: boolean;
  scatter?: readonly PebbleTransform[];
  onReady: () => void;
  onFallback: () => void;
  onEngage?: (engagement: OrnamentEngagement) => void;
}

export const createClosingSculpture = ({
  stage,
  canvas,
  interactionRoot,
  holdAssembly = false,
  scatter,
  onReady,
  onFallback,
  onEngage,
}: ClosingSculptureOptions): SculptureController => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const runtime = {
    scene: null as SculptureScene | null,
    loading: false,
    failed: false,
    destroyed: false,
    near: false,
    visible: false,
    suspended: false,
    held: holdAssembly,
    focused: false,
    touching: false,
    frame: 0,
    previousTime: 0,
    elapsedMs: SCULPTURE_DURATION_MS,
    width: 0,
    height: 0,
    pointerX: 0,
    pointerY: 0,
    pointerCanvasX: 0,
    pointerCanvasY: 0,
    pointerActive: false,
    scrollDelta: 0,
    impulseX: 0,
    impulseY: 0,
    targetX: 0,
    targetY: 0,
    lastPointer: null as TouchGesturePoint | null,
    compact: false,
    rects: null as { root: DOMRect; stage: DOMRect } | null,
  };

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    runtime.frame = 0;
    runtime.previousTime = 0;
    runtime.scrollDelta = 0;
    runtime.impulseX = 0;
    runtime.impulseY = 0;
  };

  const canRender = () =>
    !(runtime.destroyed || runtime.failed || runtime.suspended) &&
    runtime.visible &&
    !document.hidden &&
    !reducedMotion.matches &&
    runtime.scene !== null;

  const renderScene = (deltaMs = 0) => {
    const { scrollDelta, impulseX, impulseY } = runtime;
    runtime.scrollDelta = 0;
    runtime.impulseX = 0;
    runtime.impulseY = 0;

    return runtime.scene?.render({
      elapsedMs: runtime.elapsedMs,
      deltaMs,
      pointerX: runtime.pointerX,
      pointerY: runtime.pointerY,
      pointerCanvasX: runtime.pointerCanvasX,
      pointerCanvasY: runtime.pointerCanvasY,
      pointerActive: runtime.pointerActive,
      scrollDelta,
      impulseX,
      impulseY,
      width: runtime.width,
      height: runtime.height,
      compact: runtime.compact,
    });
  };

  const fallBack = () => {
    cancelFrame();
    runtime.failed = true;
    runtime.scene?.dispose();
    runtime.scene = null;
    onFallback();
  };

  const tick = (time: number) => {
    runtime.frame = 0;
    if (!canRender()) return;

    const delta = runtime.previousTime ? time - runtime.previousTime : 0;
    runtime.previousTime = time;
    if (!runtime.held) {
      runtime.elapsedMs = Math.min(SCULPTURE_DURATION_MS, runtime.elapsedMs + delta);
    }
    const weight = 1 - Math.exp(-Math.max(delta, 16) / 100);
    runtime.pointerX += (runtime.targetX - runtime.pointerX) * weight;
    runtime.pointerY += (runtime.targetY - runtime.pointerY) * weight;
    const pointerMoving =
      Math.abs(runtime.targetX - runtime.pointerX) > 0.0005 ||
      Math.abs(runtime.targetY - runtime.pointerY) > 0.0005;

    if (!pointerMoving) {
      runtime.pointerX = runtime.targetX;
      runtime.pointerY = runtime.targetY;
    }

    try {
      const pebblesMoving = renderScene(delta);

      const settling = !runtime.held && runtime.elapsedMs < SCULPTURE_DURATION_MS;

      if (settling || pointerMoving || pebblesMoving) {
        runtime.frame = requestAnimationFrame(tick);
      } else {
        runtime.previousTime = 0;
      }
    } catch {
      fallBack();
    }
  };

  const requestFrame = () => {
    if (!canRender() || runtime.frame) return;
    runtime.frame = requestAnimationFrame(tick);
  };

  const measure = () => {
    const { width, height } = stage.getBoundingClientRect();
    runtime.width = width;
    runtime.height = height;
    runtime.compact = window.innerWidth < 600;
    runtime.rects = null;
    requestFrame();
  };

  const invalidateRects = () => {
    runtime.rects = null;
  };

  const measureRects = () => {
    const rects = runtime.rects ?? {
      root: interactionRoot.getBoundingClientRect(),
      stage: stage.getBoundingClientRect(),
    };
    runtime.rects = rects;

    return rects;
  };

  const whenIdle = () =>
    new Promise<void>((resolve) => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => resolve(), { timeout: 500 });
        return;
      }

      window.setTimeout(resolve, 0);
    });

  const abandoned = () => runtime.destroyed || reducedMotion.matches;

  const canPrepare = () =>
    !(runtime.loading || runtime.scene || runtime.failed || abandoned()) && runtime.near;

  const prepare = async () => {
    if (!canPrepare()) return;

    runtime.loading = true;

    try {
      const { createSculptureScene } = await import("./scene");
      if (abandoned()) return;

      await whenIdle();
      if (abandoned()) return;

      runtime.scene = createSculptureScene({ canvas, scatter });
      const startsScattered = holdAssembly || !runtime.visible;
      runtime.elapsedMs = startsScattered ? 0 : SCULPTURE_DURATION_MS;
      measure();
      renderScene();
      onReady();
      requestFrame();
    } catch {
      if (!runtime.destroyed) fallBack();
    } finally {
      runtime.loading = false;
    }
  };

  const nearObserver = new IntersectionObserver(
    ([entry]) => {
      runtime.near = Boolean(entry?.isIntersecting);
      if (runtime.near) void prepare();
    },
    { rootMargin: "600px 0px" },
  );

  const visibilityObserver = new IntersectionObserver(([entry]) => {
    runtime.visible = Boolean(entry?.isIntersecting);
    if (runtime.visible) requestFrame();
    else cancelFrame();
  });

  const resizeObserver = new ResizeObserver(measure);

  const handleVisibility = () => {
    if (document.hidden) cancelFrame();
    else requestFrame();
  };

  const handleMotionPreference = () => {
    if (reducedMotion.matches) {
      cancelFrame();
      runtime.scene?.dispose();
      runtime.scene = null;
      onFallback();
    } else {
      void prepare();
    }
  };

  const aimAt = ({ clientX, clientY }: TouchGesturePoint) => {
    const { root: rect, stage: artwork } = measureRects();
    runtime.targetX = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    runtime.targetY = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
    runtime.pointerCanvasX = ((clientX - artwork.left) / artwork.width) * 2 - 1;
    runtime.pointerCanvasY = ((clientY - artwork.top) / artwork.height) * 2 - 1;
    runtime.pointerActive =
      Math.abs(runtime.pointerCanvasX) <= 1.1 && Math.abs(runtime.pointerCanvasY) <= 1.1;
  };

  const followTouch = (point: TouchGesturePoint) => {
    aimAt(point);
    runtime.pointerActive = true;
    requestFrame();
  };

  const handlePointer = (event: PointerEvent) => {
    if (
      runtime.held ||
      !finePointer.matches ||
      event.pointerType !== "mouse" ||
      runtime.focused ||
      !canRender()
    )
      return;

    const engaged = runtime.pointerActive;
    runtime.lastPointer = { clientX: event.clientX, clientY: event.clientY };
    aimAt(event);
    if (!engaged && runtime.pointerActive) onEngage?.({ gesture: "hover", pointer: "mouse" });
    requestFrame();
  };

  const handlePointerLeave = () => {
    if (runtime.touching) return;

    runtime.pointerActive = false;
    requestFrame();
  };

  const handleFocusIn = () => {
    runtime.focused = true;
    runtime.pointerActive = false;
    runtime.targetX = runtime.pointerX;
    runtime.targetY = runtime.pointerY;
    requestFrame();
  };

  const handleFocusOut = (event: FocusEvent) => {
    runtime.focused =
      event.relatedTarget instanceof Node && interactionRoot.contains(event.relatedTarget);
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    if (runtime.failed || runtime.destroyed) return;

    fallBack();
  };

  const touchGesture = createTouchGesture({
    element: stage,
    enabled: () => !(runtime.held || runtime.focused) && canRender(),
    onEngage: (point) => {
      runtime.touching = true;
      followTouch(point);
    },
    onMove: followTouch,
    onRelease: ({ velocityX, velocityY, tap, pointerType }) => {
      runtime.touching = false;
      runtime.pointerActive = false;
      runtime.targetX = 0;
      runtime.targetY = 0;
      runtime.impulseX = Math.max(-120, Math.min(120, velocityX * TOUCH_IMPULSE_SCALE));
      runtime.impulseY = Math.max(-120, Math.min(120, -velocityY * TOUCH_IMPULSE_SCALE));
      requestFrame();
      onEngage?.({ gesture: tap ? "tap" : "drag", pointer: pointerType });
    },
  });

  const stopObservingScroll = observeSculptureScroll({
    target: interactionRoot,
    onDelta: (delta) => {
      if (runtime.held || !canRender() || runtime.focused || runtime.touching) return;

      runtime.scrollDelta = Math.max(-120, Math.min(120, runtime.scrollDelta + delta));
      if (runtime.lastPointer) {
        invalidateRects();
        aimAt(runtime.lastPointer);
      }
      runtime.pointerActive = false;
      requestFrame();
    },
  });

  nearObserver.observe(stage);
  visibilityObserver.observe(stage);
  resizeObserver.observe(stage);
  document.addEventListener("visibilitychange", handleVisibility);
  reducedMotion.addEventListener("change", handleMotionPreference);
  window.addEventListener("pointermove", handlePointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", handlePointerLeave);
  interactionRoot.addEventListener("focusin", handleFocusIn);
  interactionRoot.addEventListener("focusout", handleFocusOut);
  canvas.addEventListener("webglcontextlost", handleContextLost);
  window.addEventListener("scroll", invalidateRects, { passive: true });

  return {
    assemble: () => {
      if (!runtime.held) return;

      runtime.held = false;
      requestFrame();
    },
    setSuspended: (suspended) => {
      runtime.suspended = suspended;
      if (suspended) cancelFrame();
      else requestFrame();
    },
    destroy: () => {
      runtime.destroyed = true;
      cancelFrame();
      nearObserver.disconnect();
      visibilityObserver.disconnect();
      resizeObserver.disconnect();
      stopObservingScroll();
      touchGesture.destroy();
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotion.removeEventListener("change", handleMotionPreference);
      window.removeEventListener("pointermove", handlePointer);
      document.documentElement.removeEventListener("pointerleave", handlePointerLeave);
      interactionRoot.removeEventListener("focusin", handleFocusIn);
      interactionRoot.removeEventListener("focusout", handleFocusOut);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("scroll", invalidateRects);
      runtime.scene?.dispose();
      runtime.scene = null;
    },
  };
};
