import type { OrnamentEngagement } from "$lib/analytics/types";
import type {
  DitherImageController,
  DitherImageMotion,
  DitherImagePoint,
  DitherImagePreset,
  DitherImageProgram,
  DitherImageSource,
  DitherPictureSource,
} from "./types";
import { createTouchGesture } from "$lib/components/homepage/touch-gesture";
import { DITHER_FRAME_INTERVAL_MS, DITHER_MAX_DELTA_MS, DITHER_SCROLL_GUARD_MS } from "./constants";
import {
  chaseLight,
  clearLensVariables,
  easeLensOpen,
  lensRadii,
  publishLensVariables,
} from "./image-lens";
import { createDitherImageProgram } from "./image-program";
import { toFramePoint, withinLensReach } from "./lens-scroll";

interface DitherImageFieldOptions {
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  preset: DitherImagePreset;
  source: DitherImageSource;
  motion: DitherImageMotion;
  onReady: () => void;
  onFallback: () => void;
  onEngage?: (engagement: OrnamentEngagement) => void;
}

const loadPicture = ({ picture, sizes }: DitherPictureSource) => {
  const frame = document.createElement("picture");
  const sources = Object.entries(picture.sources).map(([format, srcset]) => {
    const source = document.createElement("source");
    source.type = `image/${format}`;
    source.srcset = srcset;
    source.sizes = sizes;
    return source;
  });
  const image = new Image();
  image.decoding = "async";
  frame.append(...sources, image);
  image.src = picture.img.src;
  return image.decode().then(() => image);
};

export const createDitherImageField = ({
  stage,
  canvas,
  preset,
  source,
  motion,
  onReady,
  onFallback,
  onEngage,
}: DitherImageFieldOptions): DitherImageController => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const surface = stage.parentElement ?? stage;
  const runtime = {
    program: null as DitherImageProgram | null,
    preparing: false,
    failed: false,
    destroyed: false,
    near: false,
    visible: false,
    suspended: false,
    hovering: false,
    touching: false,
    settled: true,
    frame: 0,
    previousTime: 0,
    elapsedMs: 0,
    renderedMs: 0,
    width: 0,
    height: 0,
    extent: 0,
    light: { x: 0, y: 0 } as DitherImagePoint,
    target: { x: 0, y: 0 } as DitherImagePoint,
    open: 0,
    returning: false,
    pointer: null as DitherImagePoint | null,
    client: null as DitherImagePoint | null,
    scrollFrame: 0,
    scrolledAt: Number.NEGATIVE_INFINITY,
  };

  const clampToFrame = (point: DitherImagePoint): DitherImagePoint => ({
    x: Math.min(Math.max(point.x, 0), runtime.width),
    y: Math.min(Math.max(point.y, 0), runtime.height),
  });

  const restPoint = (): DitherImagePoint => ({
    x: preset.rest[0] * runtime.width,
    y: preset.rest[1] * runtime.height,
  });

  const cancelFrame = () => {
    cancelAnimationFrame(runtime.frame);
    cancelAnimationFrame(runtime.scrollFrame);
    runtime.frame = 0;
    runtime.scrollFrame = 0;
    runtime.previousTime = 0;
  };

  const canDrift = () =>
    !(runtime.destroyed || runtime.failed || runtime.suspended) &&
    runtime.visible &&
    !document.hidden &&
    !reducedMotion.matches &&
    motion === "light" &&
    (preset.speed > 0 || !runtime.settled) &&
    runtime.program !== null;

  const fallBack = () => {
    cancelFrame();
    clearLensVariables(surface);
    runtime.failed = true;
    const { program } = runtime;
    runtime.program = null;
    program?.dispose();
    onFallback();
  };

  const draw = () => {
    if (!runtime.program) return;

    const radii = lensRadii({ preset, extent: runtime.extent, open: runtime.open });
    try {
      runtime.program.render({
        elapsedMs: runtime.elapsedMs,
        width: runtime.width,
        height: runtime.height,
        extent: runtime.extent,
        pixelRatio: window.devicePixelRatio,
        light: runtime.light,
        lensCore: radii.core,
        open: runtime.open,
      });
      runtime.renderedMs = runtime.elapsedMs;
      publishLensVariables({
        surface,
        centre: runtime.pointer ?? runtime.light,
        radii,
        open: runtime.open,
      });
    } catch {
      fallBack();
    }
  };

  const easeOpen = (deltaMs: number) => {
    runtime.open = easeLensOpen({ open: runtime.open, hovering: runtime.hovering, deltaMs });

    return runtime.open === (runtime.hovering ? 1 : 0);
  };

  const tick = (time: number) => {
    runtime.frame = 0;
    if (!canDrift()) return;

    const delta = runtime.previousTime
      ? Math.min(time - runtime.previousTime, DITHER_MAX_DELTA_MS)
      : 0;
    runtime.previousTime = time;
    runtime.elapsedMs += runtime.hovering ? 0 : delta;
    const { point, settled } = chaseLight({
      current: runtime.light,
      target: runtime.target,
      deltaMs: delta,
    });
    runtime.light = point;
    const wasSettled = runtime.settled;
    const lensSettled = easeOpen(delta);
    runtime.settled = settled && lensSettled;
    if (runtime.returning && runtime.open === 0) {
      runtime.returning = false;
      runtime.pointer = null;
      runtime.target = restPoint();
      runtime.settled = false;
    }
    if (
      runtime.elapsedMs - runtime.renderedMs >= DITHER_FRAME_INTERVAL_MS ||
      !runtime.settled ||
      !wasSettled
    ) {
      draw();
    }
    if (canDrift()) runtime.frame = requestAnimationFrame(tick);
  };

  const requestFrame = () => {
    if (!canDrift() || runtime.frame) return;

    runtime.frame = requestAnimationFrame(tick);
  };

  const snapToTarget = () => {
    runtime.light = runtime.target;
    runtime.open = runtime.hovering ? 1 : 0;
    runtime.settled = true;
  };

  const park = () => {
    if (!(runtime.hovering || runtime.returning || runtime.open > 0)) return;

    runtime.hovering = false;
    runtime.returning = false;
    runtime.client = null;
    runtime.pointer = null;
    runtime.target = restPoint();
    snapToTarget();
    draw();
  };

  const measure = () => {
    const box = stage.getBoundingClientRect();
    runtime.width = box.width;
    runtime.height = box.height;
    runtime.extent = Math.max(
      Math.min(box.width, surface.clientWidth || box.width),
      Math.min(box.height, surface.clientHeight || box.height),
    );
    if (!runtime.hovering) {
      runtime.target = restPoint();
      snapToTarget();
    }
    draw();
    requestFrame();
  };

  const attach = (program: DitherImageProgram | null) => {
    runtime.preparing = false;
    if (runtime.destroyed) {
      program?.dispose();
      return;
    }
    if (!program) {
      fallBack();
      return;
    }

    runtime.program = program;
    measure();
    if (!runtime.failed) onReady();
  };

  const acquire = () => (source.kind === "flat" ? Promise.resolve(null) : loadPicture(source));

  const prepare = () => {
    if (runtime.program || runtime.preparing || runtime.failed || runtime.destroyed) return;
    if (!runtime.near) return;

    runtime.preparing = true;
    void acquire()
      .then((image) => createDitherImageProgram({ canvas, preset, image }))
      .then(attach, () => {
        runtime.preparing = false;
        if (!runtime.destroyed) fallBack();
      });
  };

  const acceptsHover = () => motion === "light" && finePointer.matches;

  const acceptsPointer = (event: PointerEvent) => acceptsHover() && event.pointerType === "mouse";

  const fromClient = (client: DitherImagePoint) =>
    toFramePoint({ client, box: stage.getBoundingClientRect() });

  const travelled = (event: PointerEvent) => {
    const previous = runtime.client;
    runtime.client = { x: event.clientX, y: event.clientY };

    return previous !== null && (previous.x !== event.clientX || previous.y !== event.clientY);
  };

  const aim = (target: DitherImagePoint) => {
    runtime.target = target;
    runtime.settled = false;
    if (reducedMotion.matches) {
      snapToTarget();
      draw();
      return;
    }

    requestFrame();
  };

  const withinReach = (point: DitherImagePoint) =>
    withinLensReach({ point, width: runtime.width, height: runtime.height, lens: preset.lens });

  const release = () => {
    if (!runtime.hovering) return;

    runtime.hovering = false;
    if (reducedMotion.matches) {
      runtime.pointer = null;
      aim(restPoint());
      return;
    }

    runtime.returning = true;
    aim(clampToFrame(runtime.pointer ?? restPoint()));
  };

  const follow = (point: DitherImagePoint) => {
    runtime.pointer = point;
    if (!withinReach(point)) {
      release();
      return;
    }
    if (!runtime.hovering) {
      runtime.hovering = true;
      runtime.returning = false;
      runtime.open = 1;
      runtime.target = clampToFrame(point);
      if (!runtime.touching) onEngage?.({ gesture: "hover", pointer: "mouse" });
      draw();
    }
    aim(clampToFrame(point));
  };

  const handlePointer = (event: PointerEvent) => {
    if (!(runtime.visible && acceptsPointer(event) && travelled(event))) return;

    const point = fromClient({ x: event.clientX, y: event.clientY });
    const guarded =
      !runtime.hovering && performance.now() - runtime.scrolledAt < DITHER_SCROLL_GUARD_MS;
    if (guarded && withinReach(point)) {
      runtime.pointer = point;
      return;
    }

    follow(point);
  };

  const handleDocumentLeave = () => {
    if (runtime.touching) return;

    runtime.client = null;
    release();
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
    if (runtime.visible) {
      requestFrame();
      return;
    }

    park();
    cancelFrame();
  });

  const resizeObserver = new ResizeObserver(measure);

  const handleVisibility = () => {
    if (!document.hidden) {
      requestFrame();
      return;
    }

    park();
    cancelFrame();
  };

  const handleMotionPreference = () => {
    if (!reducedMotion.matches) {
      requestFrame();
      return;
    }

    cancelFrame();
    snapToTarget();
    draw();
  };

  const followScroll = () => {
    runtime.scrollFrame = 0;
    const { client } = runtime;
    if (!(client && runtime.visible)) return;

    follow(fromClient(client));
  };

  const handleScroll = () => {
    runtime.scrolledAt = performance.now();
    if (!(runtime.client && runtime.visible && acceptsHover()) || runtime.scrollFrame) return;

    runtime.scrollFrame = requestAnimationFrame(followScroll);
  };

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    if (!(runtime.failed || runtime.destroyed)) fallBack();
  };

  const touchGesture = createTouchGesture({
    element: surface,
    enabled: () =>
      motion === "light" &&
      runtime.visible &&
      !(runtime.suspended || runtime.destroyed || runtime.failed) &&
      runtime.program !== null,
    onEngage: (point) => {
      runtime.touching = true;
      runtime.client = null;
      follow(fromClient({ x: point.clientX, y: point.clientY }));
    },
    onMove: (point) => {
      runtime.client = null;
      follow(fromClient({ x: point.clientX, y: point.clientY }));
    },
    onRelease: ({ tap, pointerType }) => {
      runtime.touching = false;
      release();
      onEngage?.({ gesture: tap ? "tap" : "drag", pointer: pointerType });
    },
  });

  nearObserver.observe(stage);
  visibilityObserver.observe(stage);
  resizeObserver.observe(stage);
  document.addEventListener("visibilitychange", handleVisibility);
  reducedMotion.addEventListener("change", handleMotionPreference);
  canvas.addEventListener("webglcontextlost", handleContextLost);
  window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
  window.addEventListener("pointermove", handlePointer, { passive: true });
  window.addEventListener("pointercancel", handleDocumentLeave, { passive: true });
  document.addEventListener("pointerleave", handleDocumentLeave);

  return {
    setSuspended: (suspended) => {
      runtime.suspended = suspended;
      if (!suspended) {
        requestFrame();
        return;
      }

      park();
      cancelFrame();
    },
    destroy: () => {
      runtime.destroyed = true;
      cancelFrame();
      clearLensVariables(surface);
      nearObserver.disconnect();
      visibilityObserver.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      reducedMotion.removeEventListener("change", handleMotionPreference);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("pointermove", handlePointer);
      window.removeEventListener("pointercancel", handleDocumentLeave);
      document.removeEventListener("pointerleave", handleDocumentLeave);
      touchGesture.destroy();
      const { program } = runtime;
      runtime.program = null;
      program?.dispose();
    },
  };
};
