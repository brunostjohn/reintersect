import type { Viewport } from "#geometry/types.ts";
import type { PassportTheme } from "#types.ts";
import type { MapFrame } from "./frame";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { restingLook } from "#render/map/look.ts";
import { createMapPainter } from "#render/map/mapPainter.ts";
import { passportVoice } from "#voice.ts";
import { recordingContext } from "./recordingContext";
import {
  createPassportRenderer,
  DPR_RESTORE_IDLE_MS,
  MAX_DPR,
  NO_MAP_HITS,
  REDUCED_DPR,
} from "./renderer";
import { PASSPORT_THEMES } from "./theme";

vi.mock("#render/map/mapPainter.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#render/map/mapPainter.ts")>();

  return {
    ...actual,
    createMapPainter: vi.fn((options: Parameters<typeof actual.createMapPainter>[0]) => {
      const painter = actual.createMapPainter(options);

      return { ...painter, paint: vi.fn(painter.paint), prepare: vi.fn(painter.prepare) };
    }),
  };
});

interface DomSlot {
  next: number;
}

interface PathSlot {
  built: number;
}

interface ThemeSlot {
  current: PassportTheme;
}

type ResizeCallback = (entries: ReadonlyArray<{ readonly contentRect: Viewport }>) => void;

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.small));

const CSS_SIZE = { width: 800, height: 600 };

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const mapOf = (overrides: Partial<MapFrame> = {}): MapFrame => ({
  view: { x: 0, y: 0, z: 1 },
  fit: 264,
  nowMs: 0,
  dtMs: 16.7,
  introMs: REDUCED_INTRO_MS,
  zoomVelocity: 0,
  moved: false,
  focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
  look: restingLook(SCENE.world.territories.length),
  ...overrides,
});

const surfaceContext = () =>
  new Proxy(recordingContext().ctx, {
    get: (target, key) =>
      key === "createRadialGradient"
        ? () => ({ addColorStop: () => undefined })
        : Reflect.get(target, key),
  });

const stubPaths = () => {
  const slot: PathSlot = { built: 0 };

  vi.stubGlobal(
    "Path2D",
    class CountedPath2D {
      constructor() {
        slot.built += 1;
      }

      moveTo() {
        return undefined;
      }

      lineTo() {
        return undefined;
      }
    },
  );

  return slot;
};

const lastPainter = () => {
  const result = vi.mocked(createMapPainter).mock.results.at(-1);

  if (result?.type !== "return") throw new Error("no map painter was created");

  return result.value;
};

const stubDom = () => {
  const frames = new Map<number, (nowMs: number) => void>();
  const observers: ResizeCallback[] = [];
  const slot: DomSlot = { next: 1 };

  vi.stubGlobal("requestAnimationFrame", (callback: (nowMs: number) => void) => {
    const handle = slot.next;

    slot.next += 1;
    frames.set(handle, callback);

    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => frames.delete(handle));
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal(
    "Image",
    class OfflineImage {
      src = "";

      decode() {
        return Promise.reject(new Error("offline"));
      }
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class ManualResizeObserver {
      constructor(callback: ResizeCallback) {
        observers.push(callback);
      }

      observe() {
        return undefined;
      }

      disconnect() {
        return undefined;
      }
    },
  );

  return {
    pending: () => frames.size,
    flushFrames: (nowMs: number) => {
      const callbacks = [...frames.values()];

      frames.clear();

      for (const callback of callbacks) callback(nowMs);
    },
    resize: (contentRect: Viewport) => {
      for (const observer of observers) observer([{ contentRect }]);
    },
  };
};

interface CanvasOptions {
  readonly ctx: CanvasRenderingContext2D | null;
  readonly fontsReady: Promise<unknown>;
  readonly idle?: (task: () => void) => number;
}

const canvasWith = ({ ctx, fontsReady, idle }: CanvasOptions) => {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => main,
    getBoundingClientRect: () => CSS_SIZE,
    ownerDocument: {
      createElement: () => ({ getContext: () => surfaceContext() }),
      defaultView: {
        devicePixelRatio: 3,
        matchMedia: () => new EventTarget(),
        requestIdleCallback: idle,
        cancelIdleCallback: () => undefined,
      },
      fonts: { load: () => fontsReady },
    },
  };
  const main =
    ctx === null
      ? null
      : new Proxy(ctx, {
          get: (target, key) => (key === "canvas" ? canvas : Reflect.get(target, key)),
        });

  return canvas as unknown as HTMLCanvasElement;
};

interface RendererWithOptions {
  readonly theme?: ThemeSlot;
  readonly next?: () => MapFrame;
  readonly animating?: () => boolean;
}

const rendererWith = (
  canvas: HTMLCanvasElement,
  { theme = { current: "dark" }, next = mapOf, animating = () => false }: RendererWithOptions = {},
) => {
  const frame = vi.fn((_nowMs: number, _viewport: Viewport, _dtMs: number) => next());
  const renderer = createPassportRenderer({
    canvas,
    scene: SCENE,
    countLine: passportVoice("app", "").countLine,
    frame,
    theme: () => theme.current,
    isAnimating: animating,
    reducedMotion: () => false,
  });

  return { frame, renderer };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("createPassportRenderer", () => {
  it("is a no-op when the 2D context is unavailable", () => {
    const { frame, renderer } = rendererWith(
      canvasWith({ ctx: null, fontsReady: Promise.resolve() }),
    );

    renderer.draw(mapOf());
    renderer.request();
    renderer.prepareMap();
    renderer.destroy();

    expect(renderer.mapHits()).toBe(NO_MAP_HITS);
    expect(renderer.stats()).toEqual({ frameMs: 0, dpr: 1 });
    expect(frame).not.toHaveBeenCalled();
  });

  it("paints only once fonts are ready and caps the backing store at 2x", async () => {
    const dom = stubDom();

    stubPaths();

    const gate: { release: () => void } = { release: () => undefined };
    const fontsReady = new Promise<void>((resolve) => {
      gate.release = resolve;
    });
    const canvas = canvasWith({ ctx: recordingContext().ctx, fontsReady });
    const { frame, renderer } = rendererWith(canvas);

    renderer.request();
    dom.flushFrames(16);

    expect(frame).not.toHaveBeenCalled();

    gate.release();
    await settle();
    dom.flushFrames(32);

    expect(frame).toHaveBeenCalledExactlyOnceWith(32, CSS_SIZE, 16.7);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(renderer.stats().dpr).toBe(MAX_DPR);

    dom.resize({ width: 390, height: 844 });

    expect(frame).toHaveBeenLastCalledWith(expect.any(Number), { width: 390, height: 844 }, 0);
    expect([canvas.width, canvas.height]).toEqual([780, 1688]);
    renderer.destroy();
  });

  it("drops to 1.25x while frames run slow and restores after idling", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    stubDom();
    stubPaths();

    const canvas = canvasWith({ ctx: recordingContext().ctx, fontsReady: Promise.resolve() });
    const { renderer } = rendererWith(canvas);

    for (const _ of Array.from({ length: 21 })) {
      renderer.draw(mapOf());
      vi.advanceTimersByTime(30);
    }

    const [, env] = vi.mocked(lastPainter().paint).mock.lastCall ?? [];

    expect(renderer.stats().dpr).toBe(REDUCED_DPR);
    expect(canvas.width).toBe(1000);
    expect(env).toMatchObject({ dpr: MAX_DPR, backingDpr: REDUCED_DPR });

    vi.advanceTimersByTime(DPR_RESTORE_IDLE_MS);
    renderer.draw(mapOf());

    expect(renderer.stats().dpr).toBe(MAX_DPR);
    expect(canvas.width).toBe(1600);
    renderer.destroy();
  });

  it("paints map frames with the map painter and keeps its hits", () => {
    stubDom();
    stubPaths();

    const recording = recordingContext();
    const { renderer } = rendererWith(
      canvasWith({ ctx: recording.ctx, fontsReady: Promise.resolve() }),
    );
    const frame = mapOf();

    expect(renderer.mapHits()).toBe(NO_MAP_HITS);

    renderer.draw(frame);

    const hits = renderer.mapHits();

    expect(lastPainter().paint).toHaveBeenCalledExactlyOnceWith(frame, {
      theme: "dark",
      viewport: CSS_SIZE,
      dpr: MAX_DPR,
      backingDpr: MAX_DPR,
      reducedMotion: false,
    });
    expect(hits.nodes.length).toBeGreaterThan(0);
    expect(hits.territories).toHaveLength(SCENE.world.territories.length);
    expect(recording.touched.has("filter")).toBe(false);
    expect(recording.touched.has("shadowBlur")).toBe(false);
    expect(recording.touched.has("getImageData")).toBe(false);
    renderer.destroy();
  });

  it("keeps the loop running while the painter or the owner is animating", async () => {
    const dom = stubDom();

    stubPaths();

    const owner = { animating: true };
    const intro = { introMs: REDUCED_INTRO_MS };
    const { renderer } = rendererWith(
      canvasWith({ ctx: recordingContext().ctx, fontsReady: Promise.resolve() }),
      { next: () => mapOf(intro), animating: () => owner.animating },
    );

    await settle();
    dom.flushFrames(16);

    expect(dom.pending()).toBe(1);

    owner.animating = false;
    intro.introMs = 0;
    dom.flushFrames(32);

    expect(lastPainter().busy()).toBe(true);
    expect(dom.pending()).toBe(1);
    renderer.destroy();
  });

  it("builds the map terrain in idle time ahead of the first map frame", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    stubDom();

    const paths = stubPaths();
    const fallback = rendererWith(
      canvasWith({ ctx: recordingContext().ctx, fontsReady: Promise.resolve() }),
    ).renderer;

    fallback.prepareMap();

    expect(createMapPainter).not.toHaveBeenCalled();

    vi.advanceTimersByTime(200);

    const { built } = paths;

    expect(lastPainter().prepare).toHaveBeenCalledOnce();
    expect(built).toBeGreaterThan(0);

    fallback.draw(mapOf());

    expect(paths.built).toBe(built);
    expect(createMapPainter).toHaveBeenCalledOnce();
    fallback.destroy();

    const idle: { task: () => void } = { task: () => undefined };
    const idled = rendererWith(
      canvasWith({
        ctx: recordingContext().ctx,
        fontsReady: Promise.resolve(),
        idle: (task) => {
          idle.task = task;

          return 1;
        },
      }),
    ).renderer;

    idled.prepareMap();

    expect(createMapPainter).toHaveBeenCalledOnce();

    idle.task();

    expect(createMapPainter).toHaveBeenCalledTimes(2);
    expect(lastPainter().prepare).toHaveBeenCalledOnce();
    idled.destroy();
  });

  it("builds the map terrain at once when asked, dropping the pending idle build", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    stubDom();
    stubPaths();

    const { renderer } = rendererWith(
      canvasWith({ ctx: recordingContext().ctx, fontsReady: Promise.resolve() }),
    );

    renderer.prepareMap();
    renderer.prepareMapNow();

    expect(lastPainter().prepare).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(200);

    expect(lastPainter().prepare).toHaveBeenCalledOnce();
    renderer.destroy();
  });

  it("repaints the ground in the new theme when the theme flips", () => {
    stubDom();
    stubPaths();

    const recording = recordingContext();
    const theme: ThemeSlot = { current: "dark" };
    const { renderer } = rendererWith(
      canvasWith({ ctx: recording.ctx, fontsReady: Promise.resolve() }),
      { theme },
    );

    const groundOf = () => {
      const start = recording.calls.length;

      renderer.draw(mapOf());

      return recording.calls.slice(start).find((call) => call.method === "fillRect")?.state
        .fillStyle;
    };

    expect(groundOf()).toBe(PASSPORT_THEMES.dark.ground);

    theme.current = "light";

    expect(groundOf()).toBe(PASSPORT_THEMES.light.ground);
    renderer.destroy();
  });
});
