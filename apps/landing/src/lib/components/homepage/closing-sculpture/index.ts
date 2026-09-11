import type { PebbleTransform, SculptureController, SculptureScene } from "./types";
import { SCULPTURE_DURATION_MS } from "./geometry";
import { observeSculptureScroll } from "./scroll-input";

interface ClosingSculptureOptions {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  interactionRoot: HTMLElement;
  holdAssembly?: boolean;
  scatter?: readonly PebbleTransform[];
  onReady: () => void;
  onFallback: () => void;
}

export const createClosingSculpture = ({
  stage,
  canvas,
  interactionRoot,
  holdAssembly = false,
  scatter,
  onReady,
  onFallback,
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
    targetX: 0,
    targetY: 0,
    compact: false,
    rects: null as { root: DOMRect; stage: DOMRect } | null,
  };

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    runtime.frame = 0;
    runtime.previousTime = 0;
    runtime.scrollDelta = 0;
  };

  const canRender = () =>
    !(runtime.destroyed || runtime.failed || runtime.suspended) &&
    runtime.visible &&
    !document.hidden &&
    !reducedMotion.matches &&
    runtime.scene !== null;

  const renderScene = (deltaMs = 0) => {
    const { scrollDelta } = runtime;
    runtime.scrollDelta = 0;

    return runtime.scene?.render({
      elapsedMs: runtime.elapsedMs,
      deltaMs,
      pointerX: runtime.pointerX,
      pointerY: runtime.pointerY,
      pointerCanvasX: runtime.pointerCanvasX,
      pointerCanvasY: runtime.pointerCanvasY,
      pointerActive: runtime.pointerActive,
      scrollDelta,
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

  const handlePointer = (event: PointerEvent) => {
    if (
      runtime.held ||
      !finePointer.matches ||
      event.pointerType !== "mouse" ||
      runtime.focused ||
      !canRender()
    )
      return;

    const { root: rect, stage: artwork } = measureRects();
    runtime.targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    runtime.targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
    runtime.pointerCanvasX = ((event.clientX - artwork.left) / artwork.width) * 2 - 1;
    runtime.pointerCanvasY = ((event.clientY - artwork.top) / artwork.height) * 2 - 1;
    runtime.pointerActive =
      Math.abs(runtime.pointerCanvasX) <= 1.1 && Math.abs(runtime.pointerCanvasY) <= 1.1;
    requestFrame();
  };

  const handlePointerLeave = () => {
    runtime.pointerActive = false;
    if (runtime.focused) return;
    runtime.targetX = 0;
    runtime.targetY = 0;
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

  const stopObservingScroll = observeSculptureScroll({
    target: interactionRoot,
    onDelta: (delta) => {
      if (runtime.held || !canRender() || runtime.focused) return;

      runtime.scrollDelta = Math.max(-120, Math.min(120, runtime.scrollDelta + delta));
      runtime.pointerActive = false;
      runtime.targetX = 0;
      runtime.targetY = 0;
      requestFrame();
    },
  });

  nearObserver.observe(stage);
  visibilityObserver.observe(stage);
  resizeObserver.observe(stage);
  document.addEventListener("visibilitychange", handleVisibility);
  reducedMotion.addEventListener("change", handleMotionPreference);
  interactionRoot.addEventListener("pointermove", handlePointer);
  interactionRoot.addEventListener("pointerleave", handlePointerLeave);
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
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotion.removeEventListener("change", handleMotionPreference);
      interactionRoot.removeEventListener("pointermove", handlePointer);
      interactionRoot.removeEventListener("pointerleave", handlePointerLeave);
      interactionRoot.removeEventListener("focusin", handleFocusIn);
      interactionRoot.removeEventListener("focusout", handleFocusOut);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("scroll", invalidateRects);
      runtime.scene?.dispose();
      runtime.scene = null;
    },
  };
};
