import type { Viewport } from "#geometry/types.ts";
import type { MapFrame, MapHits } from "./frame";
import type { PassportRendererHandle, PassportRendererOptions } from "./types";
import { createMapPainter } from "#render/map/mapPainter.ts";
import { waitForPassportFonts } from "./fonts";
import { createFrameLoop } from "./frameLoop";
import { createFrameTiming } from "./frameTiming";

export const MAX_DPR = 2;

export const REDUCED_DPR = 1.25;

const SLOW_FRAME_MS = 22;

export const DPR_RESTORE_IDLE_MS = 300;

const PREPARE_FALLBACK_MS = 200;

export const NO_MAP_HITS: MapHits = { nodes: [], territories: [] };

const NOOP_RENDERER: PassportRendererHandle = {
  draw: () => undefined,
  stats: () => ({ frameMs: 0, dpr: 1 }),
  destroy: () => undefined,
  request: () => undefined,
  viewport: () => ({ width: 0, height: 0 }),
  mapHits: () => NO_MAP_HITS,
  prepareMap: () => undefined,
  prepareMapNow: () => undefined,
};

interface RendererSlot {
  viewport: Viewport;
  deviceDpr: number;
  lowered: boolean;
  fontsReady: boolean;
  measureFont: string;
  restoreTimer: ReturnType<typeof setTimeout> | undefined;
  unwatchDpr: () => void;
  cancelPrepare: () => void;
  painter: ReturnType<typeof createMapPainter> | null;
  destroyed: boolean;
}

const deviceDprOf = (view: Window | null) => Math.min(MAX_DPR, view?.devicePixelRatio ?? 1);

export const createPassportRenderer = (
  options: PassportRendererOptions,
): PassportRendererHandle => {
  const { canvas, scene, countLine } = options;
  const { ownerDocument } = canvas;
  const ctx = canvas.getContext("2d");
  const measureCtx = ownerDocument.createElement("canvas").getContext("2d");

  if (ctx === null || measureCtx === null) return NOOP_RENDERER;

  const { defaultView } = ownerDocument;
  const { width, height } = canvas.getBoundingClientRect();
  const slot: RendererSlot = {
    viewport: { width, height },
    deviceDpr: deviceDprOf(defaultView),
    lowered: false,
    fontsReady: false,
    measureFont: "",
    restoreTimer: undefined,
    unwatchDpr: () => undefined,
    cancelPrepare: () => undefined,
    painter: null,
    destroyed: false,
  };
  const timing = createFrameTiming();

  const dpr = () => (slot.lowered ? Math.min(slot.deviceDpr, REDUCED_DPR) : slot.deviceDpr);

  const measure = (text: string, font: string) => {
    if (slot.measureFont !== font) {
      measureCtx.font = font;
      slot.measureFont = font;
    }

    return measureCtx.measureText(text).width;
  };

  const syncBacking = () => {
    const scale = dpr();
    const backingWidth = Math.max(1, Math.round(slot.viewport.width * scale));
    const backingHeight = Math.max(1, Math.round(slot.viewport.height * scale));

    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;
  };

  const restoreDpr = () => {
    slot.lowered = false;
    slot.restoreTimer = undefined;
    timing.reset();
    loop.request();
  };

  const adaptDpr = (clockMs: number) => {
    timing.record(clockMs);

    if (!slot.lowered && slot.deviceDpr > REDUCED_DPR && timing.full()) {
      slot.lowered = timing.meanMs() > SLOW_FRAME_MS;

      if (slot.lowered) timing.reset();
    }

    if (!slot.lowered) return;

    clearTimeout(slot.restoreTimer);
    slot.restoreTimer = setTimeout(restoreDpr, DPR_RESTORE_IDLE_MS);
  };

  const painter = () => {
    slot.painter ??= createMapPainter({
      ctx,
      scene,
      countLine,
      measure,
      onReady: () => loop.request(),
    });

    return slot.painter;
  };

  const draw = (frame: MapFrame) => {
    if (slot.destroyed || slot.viewport.width <= 0 || slot.viewport.height <= 0) return;

    adaptDpr(performance.now());
    syncBacking();

    const scale = dpr();

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    painter().paint(frame, {
      theme: options.theme(),
      viewport: slot.viewport,
      dpr: slot.deviceDpr,
      backingDpr: scale,
      reducedMotion: options.reducedMotion(),
    });
  };

  const render = (nowMs: number, dtMs: number) => {
    if (slot.destroyed || !slot.fontsReady) return;
    if (slot.viewport.width <= 0 || slot.viewport.height <= 0) return;

    draw(options.frame(nowMs, slot.viewport, dtMs));
  };

  const prepareMap = () => {
    const task = () => painter().prepare();

    if (slot.destroyed) return;

    slot.cancelPrepare();

    if (defaultView?.requestIdleCallback === undefined) {
      const timer = setTimeout(task, PREPARE_FALLBACK_MS);

      slot.cancelPrepare = () => clearTimeout(timer);
      return;
    }

    const handle = defaultView.requestIdleCallback(task);

    slot.cancelPrepare = () => defaultView.cancelIdleCallback(handle);
  };

  const prepareMapNow = () => {
    if (slot.destroyed) return;

    slot.cancelPrepare();
    slot.cancelPrepare = () => undefined;
    painter().prepare();
  };

  const loop = createFrameLoop({
    frame: render,
    isAnimating: () => options.isAnimating() || slot.painter?.busy() === true,
  });

  const watchDpr = (): (() => void) => {
    if (defaultView === null) return () => undefined;

    const query = defaultView.matchMedia(`(resolution: ${defaultView.devicePixelRatio}dppx)`);

    const onChange = () => {
      slot.deviceDpr = deviceDprOf(defaultView);
      slot.unwatchDpr();
      slot.unwatchDpr = watchDpr();
      render(performance.now(), 0);
    };

    query.addEventListener("change", onChange);

    return () => query.removeEventListener("change", onChange);
  };

  const observer = new ResizeObserver((entries) => {
    const resized = entries.filter(
      ({ contentRect }) =>
        contentRect.width !== slot.viewport.width || contentRect.height !== slot.viewport.height,
    );

    for (const { contentRect } of resized) {
      slot.viewport = { width: contentRect.width, height: contentRect.height };
    }

    if (resized.length > 0) render(performance.now(), 0);
  });

  const markFontsReady = () => {
    if (slot.destroyed) return;

    slot.fontsReady = true;
    loop.request();
  };

  observer.observe(canvas);
  slot.unwatchDpr = watchDpr();
  void waitForPassportFonts(ownerDocument.fonts).then(markFontsReady, markFontsReady);

  return {
    draw,
    stats: () => ({ frameMs: timing.meanMs(), dpr: dpr() }),
    request: loop.request,
    viewport: () => slot.viewport,
    mapHits: () => slot.painter?.hits() ?? NO_MAP_HITS,
    prepareMap,
    prepareMapNow,
    destroy: () => {
      slot.destroyed = true;
      loop.destroy();
      observer.disconnect();
      slot.unwatchDpr();
      slot.cancelPrepare();
      clearTimeout(slot.restoreTimer);
      slot.painter?.destroy();
    },
  };
};
