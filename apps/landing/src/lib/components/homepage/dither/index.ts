import type {
  DitherController,
  DitherFind,
  DitherPreset,
  DitherProgram,
  DitherRect,
} from "./types";
import {
  DITHER_FRAME_INTERVAL_MS,
  DITHER_INTENSITY_EASE_MS,
  DITHER_MAX_DELTA_MS,
} from "./constants";
import { createDitherProgram } from "./program";
import { DITHER_MAX_AVOID } from "./shader";

const INTENSITY_TOLERANCE = 0.004;

interface DitherFieldOptions {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  preset: DitherPreset;
  avoid: string;
  onReady: () => void;
  onFallback: () => void;
}

const toFieldRect = (rect: DOMRect, field: DOMRect): DitherRect => ({
  left: rect.left - field.left,
  top: rect.top - field.top,
  right: rect.right - field.left,
  bottom: rect.bottom - field.top,
});

const overlaps = (rect: DitherRect, width: number, height: number) =>
  rect.right > 0 && rect.bottom > 0 && rect.left < width && rect.top < height;

const blocksRow = (rect: DitherRect, box: DitherRect) =>
  rect.bottom <= box.top + 1 && rect.right > box.left && rect.left < box.right;

const clearAbove = (rect: DitherRect, field: DOMRect): DitherRect => ({
  left: -field.width,
  top: -field.height,
  right: 2 * field.width,
  bottom: rect.bottom,
});

const unit = (value: number) => Math.min(1, Math.max(0, value));

const sameFind = (next: DitherFind | null, current: DitherFind | null) =>
  next?.x === current?.x && next?.strength === current?.strength;

export const createDitherField = ({
  stage,
  canvas,
  preset,
  avoid,
  onReady,
  onFallback,
}: DitherFieldOptions): DitherController => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const runtime = {
    program: null as DitherProgram | null,
    failed: false,
    destroyed: false,
    near: false,
    visible: false,
    suspended: false,
    frame: 0,
    previousTime: 0,
    elapsedMs: 0,
    renderedMs: 0,
    width: 0,
    height: 0,
    intensity: 1,
    targetIntensity: 1,
    order: 1,
    find: null as DitherFind | null,
    box: { left: 0, top: 0, right: 0, bottom: 0 } as DitherRect,
    avoid: [] as DitherRect[],
  };

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    runtime.frame = 0;
    runtime.previousTime = 0;
  };

  const settled = () => runtime.intensity === runtime.targetIntensity;

  const canDrift = () =>
    !(runtime.destroyed || runtime.failed || runtime.suspended) &&
    runtime.visible &&
    !document.hidden &&
    !reducedMotion.matches &&
    (preset.speed > 0 || !settled()) &&
    runtime.program !== null;

  const fallBack = () => {
    cancelFrame();
    runtime.failed = true;
    const { program } = runtime;
    runtime.program = null;
    program?.dispose();
    onFallback();
  };

  const draw = () => {
    if (!runtime.program) return;

    try {
      runtime.program.render({
        elapsedMs: runtime.elapsedMs,
        width: runtime.width,
        height: runtime.height,
        pixelRatio: window.devicePixelRatio,
        intensity: runtime.intensity,
        order: reducedMotion.matches ? 1 : runtime.order,
        find: runtime.find,
        frame: runtime.box,
        avoid: runtime.avoid,
      });
      runtime.renderedMs = runtime.elapsedMs;
    } catch {
      fallBack();
    }
  };

  const tick = (time: number) => {
    runtime.frame = 0;
    if (!canDrift()) return;

    const delta = runtime.previousTime
      ? Math.min(time - runtime.previousTime, DITHER_MAX_DELTA_MS)
      : 0;
    runtime.previousTime = time;
    runtime.elapsedMs += delta;
    const easing = !settled();
    const weight = 1 - Math.exp(-delta / DITHER_INTENSITY_EASE_MS);
    runtime.intensity += (runtime.targetIntensity - runtime.intensity) * weight;
    if (Math.abs(runtime.targetIntensity - runtime.intensity) < INTENSITY_TOLERANCE) {
      runtime.intensity = runtime.targetIntensity;
    }
    const landed = easing && settled();
    if (runtime.elapsedMs - runtime.renderedMs >= DITHER_FRAME_INTERVAL_MS || landed) draw();
    if (canDrift()) runtime.frame = requestAnimationFrame(tick);
  };

  const requestFrame = () => {
    if (!canDrift() || runtime.frame) return;

    runtime.frame = requestAnimationFrame(tick);
  };

  const refresh = () => {
    if (canDrift()) requestFrame();
    else draw();
  };

  const measureAvoid = (field: DOMRect, box: DitherRect) => {
    if (!avoid) return [];

    const root = stage.closest("section") ?? document.body;
    return Array.from(root.querySelectorAll(avoid))
      .map((element) => toFieldRect(element.getBoundingClientRect(), field))
      .filter((rect) => overlaps(rect, field.width, field.height))
      .map((rect) => (blocksRow(rect, box) ? clearAbove(rect, field) : rect))
      .slice(0, DITHER_MAX_AVOID);
  };

  const measure = () => {
    const rect = stage.getBoundingClientRect();
    const box = (stage.parentElement ?? stage).getBoundingClientRect();
    runtime.width = rect.width;
    runtime.height = rect.height;
    runtime.box = toFieldRect(box, rect);
    runtime.avoid = measureAvoid(rect, runtime.box);
    draw();
    requestFrame();
  };

  const handleFontsReady = () => {
    if (!(runtime.destroyed || runtime.failed)) measure();
  };

  const prepare = () => {
    if (runtime.program || runtime.failed || runtime.destroyed || !runtime.near) return;

    try {
      const program = createDitherProgram({ canvas, preset });
      if (!program) {
        fallBack();
        return;
      }

      runtime.program = program;
      measure();
      if (!runtime.failed) onReady();
    } catch {
      fallBack();
    }
  };

  const nearObserver = new IntersectionObserver(
    ([entry]) => {
      runtime.near = Boolean(entry?.isIntersecting);
      if (runtime.near) prepare();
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
    if (!reducedMotion.matches) {
      requestFrame();
      return;
    }

    cancelFrame();
    if (runtime.order < 1) draw();
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    if (!(runtime.failed || runtime.destroyed)) fallBack();
  };

  const handleContextRestored = () => {
    if (runtime.destroyed || !runtime.failed) return;

    runtime.failed = false;
    prepare();
  };

  nearObserver.observe(stage);
  visibilityObserver.observe(stage);
  resizeObserver.observe(stage);
  document.addEventListener("visibilitychange", handleVisibility);
  reducedMotion.addEventListener("change", handleMotionPreference);
  canvas.addEventListener("webglcontextlost", handleContextLost);
  canvas.addEventListener("webglcontextrestored", handleContextRestored);
  void document.fonts?.ready.then(handleFontsReady);

  return {
    setLit: (lit) => {
      runtime.targetIntensity = lit ? 1 : preset.idle;
      if (!runtime.program) {
        runtime.intensity = runtime.targetIntensity;
        return;
      }
      if (reducedMotion.matches) {
        runtime.intensity = runtime.targetIntensity;
        draw();
        return;
      }

      requestFrame();
    },
    setSuspended: (suspended) => {
      runtime.suspended = suspended;
      if (suspended) cancelFrame();
      else requestFrame();
    },
    setOrder: (order) => {
      const next = unit(order);
      if (next === runtime.order) return;

      runtime.order = next;
      refresh();
    },
    setFind: (find) => {
      const next = find && { x: find.x, strength: unit(find.strength) };
      if (sameFind(next, runtime.find)) return;

      runtime.find = next;
      refresh();
    },
    destroy: () => {
      runtime.destroyed = true;
      cancelFrame();
      nearObserver.disconnect();
      visibilityObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotion.removeEventListener("change", handleMotionPreference);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      canvas.removeEventListener("webglcontextrestored", handleContextRestored);
      const { program } = runtime;
      runtime.program = null;
      program?.dispose();
    },
  };
};
