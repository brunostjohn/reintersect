import type { MockResult } from "vitest";
import type { MapFrame } from "#render/frame.ts";
import type { MapPaintEnv } from "./types";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { mapFit } from "#map/view.ts";
import { INTRO_END_MS, REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { buildTerrain } from "#terrain/buildTerrain.ts";
import { passportVoice } from "#voice.ts";
import { drawConnections } from "./connections";
import { drawFace } from "./face";
import { drawFocusLinks, drawFocusRing } from "./focusPass";
import { drawHud } from "./hud";
import { createLabelSprites } from "./labelSprites";
import { createLabelStore } from "./labelStore";
import { restingLook } from "./look";
import { createMapPainter } from "./mapPainter";
import { drawNodes } from "./nodesPass";
import { createLabelCadence } from "./paintContext";
import { drawRing, RING_RADIUS } from "./ring";
import { drawRingLabels } from "./ringLabels";
import { createRingSprites } from "./ringSprites";
import { createStoryOverlays } from "./storyOverlays";
import { selectTerrainLabels } from "./terrainLabels";
import { drawTerrain } from "./terrainPass";

vi.mock("#terrain/buildTerrain.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#terrain/buildTerrain.ts")>();

  return { ...actual, buildTerrain: vi.fn(actual.buildTerrain) };
});

vi.mock("./ring", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ring")>();

  return { ...actual, drawRing: vi.fn(actual.drawRing) };
});

vi.mock("./ringSprites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ringSprites")>();

  return {
    ...actual,
    createRingSprites: vi.fn((options: Parameters<typeof actual.createRingSprites>[0]) => {
      const sprites = actual.createRingSprites(options);

      return { draw: vi.fn(sprites.draw), pump: vi.fn(sprites.pump), clear: vi.fn(sprites.clear) };
    }),
  };
});

vi.mock("./connections", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./connections")>();

  return { ...actual, drawConnections: vi.fn(actual.drawConnections) };
});

vi.mock("./terrainPass", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./terrainPass")>();

  return { ...actual, drawTerrain: vi.fn(actual.drawTerrain) };
});

vi.mock("./nodesPass", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./nodesPass")>();

  return { ...actual, drawNodes: vi.fn(actual.drawNodes) };
});

vi.mock("./terrainLabels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./terrainLabels")>();

  return { ...actual, selectTerrainLabels: vi.fn(actual.selectTerrainLabels) };
});

vi.mock("./labelStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./labelStore")>();

  return {
    ...actual,
    createLabelStore: vi.fn((options: Parameters<typeof actual.createLabelStore>[0]) => {
      const store = actual.createLabelStore(options);

      return {
        ...store,
        update: vi.fn(store.update),
        draw: vi.fn(store.draw),
        clear: vi.fn(store.clear),
      };
    }),
  };
});

vi.mock("./labelSprites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./labelSprites")>();

  return {
    ...actual,
    createLabelSprites: vi.fn((options: Parameters<typeof actual.createLabelSprites>[0]) => {
      const sprites = actual.createLabelSprites(options);

      return { ...sprites, clear: vi.fn(sprites.clear) };
    }),
  };
});

vi.mock("./focusPass", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./focusPass")>();

  return {
    ...actual,
    drawFocusLinks: vi.fn(actual.drawFocusLinks),
    drawFocusRing: vi.fn(actual.drawFocusRing),
  };
});

vi.mock("./face", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./face")>();

  return { ...actual, drawFace: vi.fn(actual.drawFace) };
});

vi.mock("./ringLabels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ringLabels")>();

  return { ...actual, drawRingLabels: vi.fn(actual.drawRingLabels) };
});

vi.mock("./facehashImage", () => ({
  facehashImage: vi.fn(() =>
    Promise.resolve({ image: { kind: "facehash" }, width: 192, height: 192 }),
  ),
}));

vi.mock("./storyOverlays", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./storyOverlays")>();

  return {
    ...actual,
    createStoryOverlays: vi.fn((options: Parameters<typeof actual.createStoryOverlays>[0]) => {
      const overlays = actual.createStoryOverlays(options);

      return { draw: vi.fn(overlays.draw), destroy: vi.fn(overlays.destroy) };
    }),
  };
});

vi.mock("./hud", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./hud")>();

  return { ...actual, drawHud: vi.fn(actual.drawHud) };
});

class FakePath2D {
  moveTo() {
    return undefined;
  }

  lineTo() {
    return undefined;
  }
}

vi.stubGlobal("Path2D", FakePath2D);

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
});

const SCENE = toScene(makePassportFixture({ ...PASSPORT_FIXTURES.small, photos: false }));

const VIEWPORT = { width: 1200, height: 800 };

const FIT = mapFit(VIEWPORT);

const DPR = 2;

const SETTLE_FRAMES = 240;

const FRAME_MS = 16.7;

const NO_FOCUS = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const RESTING = restingLook(SCENE.world.territories.length);

const flushLoads = () => new Promise((resolve) => setTimeout(resolve, 0));

const RING_LEVEL_SIDES = new Set(
  [DPR, DPR / 2].map((resolution) => Math.ceil(2 * (RING_RADIUS * FIT + 39) * resolution)),
);

interface TestSurface {
  readonly width: number;
  readonly height: number;
  readonly recording: ReturnType<typeof recordingContext>;
}

interface ClockSlot {
  nowMs: number;
}

const surfaceContext = () => {
  const recording = recordingContext();
  const ctx = new Proxy(recording.ctx, {
    get: (target, key) =>
      key === "createRadialGradient"
        ? () => ({ addColorStop: () => undefined })
        : Reflect.get(target, key),
  });

  return { ...recording, ctx };
};

const frameAt = (overrides: Partial<MapFrame>): MapFrame => ({
  view: { x: 0, y: 0, z: 1 },
  fit: FIT,
  nowMs: 0,
  dtMs: FRAME_MS,
  introMs: REDUCED_INTRO_MS,
  zoomVelocity: 0,
  moved: false,
  focus: NO_FOCUS,
  look: RESTING,
  ...overrides,
});

const envOf = (overrides: Partial<MapPaintEnv>): MapPaintEnv => ({
  theme: "dark",
  viewport: VIEWPORT,
  dpr: DPR,
  backingDpr: DPR,
  reducedMotion: false,
  ...overrides,
});

const lastResult = <T>(results: ReadonlyArray<MockResult<T>>) => {
  const result = results.at(-1);

  if (result?.type !== "return") throw new Error("the mock did not return");

  return result.value;
};

const setup = () => {
  const main = recordingContext();
  const surfaces: TestSurface[] = [];
  const painter = createMapPainter({
    ctx: main.ctx,
    scene: SCENE,
    countLine: passportVoice("app", "").countLine,
    measure: (text) => text.length * 6,
    onReady: () => undefined,
    createSurface: (width, height) => {
      const recording = surfaceContext();

      surfaces.push({ width, height, recording });

      return { canvas: { width, height } as unknown as HTMLCanvasElement, ctx: recording.ctx };
    },
  });
  const clock: ClockSlot = { nowMs: 1000 };
  const paint = (frame: Partial<MapFrame> = {}, env: Partial<MapPaintEnv> = {}) => {
    clock.nowMs += FRAME_MS;
    painter.paint(frameAt({ nowMs: clock.nowMs, ...frame }), envOf(env));
  };
  const settle = (frame: Partial<MapFrame> = {}, env: Partial<MapPaintEnv> = {}) => {
    for (const _ of Array.from({ length: SETTLE_FRAMES })) paint(frame, env);
  };

  return {
    main,
    surfaces,
    painter,
    paint,
    settle,
    ringSprites: lastResult(vi.mocked(createRingSprites).mock.results),
    overlays: lastResult(vi.mocked(createStoryOverlays).mock.results),
    labels: lastResult(vi.mocked(createLabelStore).mock.results),
    labelSprites: lastResult(vi.mocked(createLabelSprites).mock.results),
    ringLevels: () =>
      surfaces.filter(({ width, height }) => width === height && RING_LEVEL_SIDES.has(width))
        .length,
  };
};

const lastCallOrder = (fn: (...args: never[]) => unknown) =>
  vi.mocked(fn).mock.invocationCallOrder.at(-1) ?? Number.NaN;

describe("createMapPainter", () => {
  it("paints the passes in the lab's frame order, ground first", () => {
    const { main, paint, settle, labels, ringSprites, overlays } = setup();
    const [focused] = SCENE.world.mine;

    settle();

    const start = main.calls.length;

    paint({ focus: { shown: focused, amount: 0.9, keep: null, sinceMs: 5000 } });

    const passes = {
      ring: drawRing,
      connections: drawConnections,
      terrain: drawTerrain,
      nodes: drawNodes,
      selectLabels: selectTerrainLabels,
      updateLabels: labels.update,
      drawLabels: labels.draw,
      focusLinks: drawFocusLinks,
      focusRing: drawFocusRing,
      overlays: overlays.draw,
      face: drawFace,
      ringLabels: drawRingLabels,
      hud: drawHud,
      pump: ringSprites.pump,
    };
    const ordered = Object.entries(passes)
      .map(([name, fn]) => ({ name, order: lastCallOrder(fn) }))
      .sort((a, b) => a.order - b.order)
      .map(({ name }) => name);

    expect(main.calls[start]).toMatchObject({
      method: "fillRect",
      args: [0, 0, VIEWPORT.width, VIEWPORT.height],
      state: { fillStyle: PASSPORT_THEMES.dark.ground },
    });
    expect(ordered).toEqual(Object.keys(passes));
  });

  it("never touches filter, shadowBlur or getImageData on the main context while zooming 1 to 4", () => {
    const { main, paint, ringSprites } = setup();

    for (const step of Array.from({ length: 20 }, (_, index) => index)) {
      paint({ view: { x: 0, y: 0, z: 4 ** (step / 19) }, moved: true, zoomVelocity: 1 });
    }

    expect(vi.mocked(ringSprites.draw).mock.results.some(({ value }) => value === true)).toBe(true);
    expect(main.touched.has("filter")).toBe(false);
    expect(main.touched.has("shadowBlur")).toBe(false);
    expect(main.touched.has("getImageData")).toBe(false);
  });

  it("uses the blur sprites only after the entry and once the ring blurs", () => {
    const { paint, ringSprites } = setup();
    const sprites = vi.mocked(ringSprites.draw);
    const blurred = { view: { x: 0, y: 0, z: 2 } };

    paint({ ...blurred, introMs: INTRO_END_MS - 1 });

    expect(sprites).not.toHaveBeenCalled();
    expect(drawRing).toHaveBeenCalledTimes(1);

    paint({ introMs: INTRO_END_MS });

    expect(sprites).not.toHaveBeenCalled();
    expect(drawRing).toHaveBeenCalledTimes(2);

    paint({ ...blurred, introMs: INTRO_END_MS });

    expect(sprites).toHaveBeenCalledTimes(1);
    expect(drawRing).toHaveBeenCalledTimes(2);
    expect(sprites.mock.calls[0][1].blurPx).toBeGreaterThan(0.16);
  });

  it("falls back to the live ring until the first sprite level exists", () => {
    const { paint, ringSprites } = setup();
    const blurred = { view: { x: 0, y: 0, z: 2 } };

    paint(blurred);
    paint(blurred);

    expect(vi.mocked(ringSprites.draw).mock.results.map(({ value }) => value)).toEqual([
      false,
      true,
    ]);
    expect(drawRing).toHaveBeenCalledTimes(1);
  });

  it("stays busy while labels settle after a zoom and idles once they have", () => {
    const { painter, paint, settle } = setup();

    settle();

    expect(painter.busy()).toBe(false);

    const zoomed = { view: { x: 0, y: 0, z: 2.5 } };

    paint({ ...zoomed, moved: true });

    for (const _ of Array.from({ length: 5 })) paint(zoomed);

    expect(painter.busy()).toBe(true);

    settle(zoomed);

    expect(painter.busy()).toBe(false);
  });

  it("stays busy through the entry", () => {
    const { painter, paint } = setup();

    paint({ introMs: 2000 });

    expect(painter.busy()).toBe(true);
  });

  it("clears labels and rebuilds sprites when the theme flips, but not for adaptive resolution", async () => {
    const { main, surfaces, paint, settle, labels, labelSprites, ringSprites, ringLevels } =
      setup();

    settle();
    await flushLoads();

    const clears = vi.mocked(labels.clear).mock.calls.length;
    const faces = surfaces.filter(({ width }) => width === 256).length;

    expect(ringLevels()).toBe(4);

    paint({}, { backingDpr: 1.25 });

    expect(labels.clear).toHaveBeenCalledTimes(clears);

    const start = main.calls.length;
    const built = surfaces.length;

    paint({}, { theme: "light" });

    expect(labels.clear).toHaveBeenCalledTimes(clears + 1);
    expect(labelSprites.clear).toHaveBeenCalledTimes(clears + 1);
    expect(ringSprites.clear).toHaveBeenCalledTimes(clears + 1);
    expect(main.calls[start].state.fillStyle).toBe(PASSPORT_THEMES.light.ground);

    settle({}, { theme: "light" });
    await flushLoads();

    const rebuilt = surfaces.slice(built);
    const haloes = rebuilt.flatMap(({ recording }) =>
      recording.callsOf("fillText").map((call) => call.state.fillStyle),
    );

    expect(ringLevels()).toBe(8);
    expect(surfaces.filter(({ width }) => width === 256)).toHaveLength(faces + 1);
    expect(haloes).toContain(PASSPORT_THEMES.light.ground);
    expect(haloes).not.toContain(PASSPORT_THEMES.dark.ground);
  });

  it("reports the drawn nodes and the ring-label territories as hits", () => {
    const { painter, paint } = setup();

    expect(painter.hits()).toEqual({ nodes: [], territories: [] });

    paint();

    const hits = painter.hits();

    expect(hits.nodes).toBe(lastResult(vi.mocked(drawNodes).mock.results));
    expect(hits.nodes.length).toBeGreaterThan(0);
    expect(hits.territories.map(({ territory }) => territory)).toEqual(
      SCENE.world.territories.map(({ id }) => id),
    );
  });

  it("resolves node label anchors to this frame's drawn nodes only", () => {
    const { paint } = setup();

    paint();

    const [options] = vi.mocked(createLabelStore).mock.calls.at(-1) ?? [];
    const [first] = lastResult(vi.mocked(drawNodes).mock.results);

    expect(options?.nodeAnchor?.(first.index)).toEqual(first);

    paint({ view: { x: 40, y: 40, z: 1 }, moved: true });

    expect(lastResult(vi.mocked(drawNodes).mock.results)).toEqual([]);
    expect(options?.nodeAnchor?.(first.index)).toBeUndefined();
  });

  it("offsets every screen position by the look's frame offset", () => {
    const { paint } = setup();

    paint({ look: { ...RESTING, offsetX: 120, offsetY: -40 } });

    const [painted] = vi.mocked(drawFace).mock.calls[0];

    expect([painted.cx, painted.cy]).toEqual([VIEWPORT.width / 2 + 120, VIEWPORT.height / 2 - 40]);
    expect([painted.sx(0), painted.sy(0)]).toEqual([painted.cx, painted.cy]);
  });

  it("dims the terrain labels and the HUD by the look", () => {
    const { paint, labels } = setup();
    const [focused] = SCENE.world.mine;

    paint({
      look: { ...RESTING, labelAlpha: 0.3, hudAlpha: 0.5 },
      focus: { shown: focused, amount: 1, keep: null, sinceMs: 0 },
    });

    const [[, dim]] = vi.mocked(labels.draw).mock.calls;

    expect(dim(`n${focused}`)).toBeCloseTo(0, 9);
    expect(dim("p0")).toBeCloseTo(0.3 * 0.4, 9);
    expect(vi.mocked(drawHud).mock.calls[0][1].alpha).toBeCloseTo(0.5, 9);
  });

  it("hands the look's overlays to the story overlays and destroys them with the painter", () => {
    const { painter, paint, overlays } = setup();
    const look = { ...RESTING, overlays: [{ kind: "decisions" as const, alpha: 1, elapsedMs: 0 }] };

    paint({ look });
    painter.destroy();

    expect(vi.mocked(overlays.draw).mock.calls[0][0].frame.look).toBe(look);
    expect(overlays.destroy).toHaveBeenCalledOnce();
  });

  it("builds the terrain once, ahead of the first frame when prepared", () => {
    const { painter, paint } = setup();

    painter.prepare();

    expect(buildTerrain).toHaveBeenCalledTimes(1);

    paint();
    paint();
    painter.prepare();

    const [first, second] = vi.mocked(drawTerrain).mock.calls.map(([, paths]) => paths);

    expect(buildTerrain).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it("builds the terrain on the first frame when nothing prepared it", () => {
    const { paint } = setup();

    expect(buildTerrain).not.toHaveBeenCalled();

    paint();

    expect(buildTerrain).toHaveBeenCalledTimes(1);
  });
});

describe("createLabelCadence", () => {
  it("re-picks every 120ms while dirty, at once on a zoom jump, and through the entry tail", () => {
    const cadence = createLabelCadence();
    const at = (nowMs: number, overrides: Partial<MapFrame> = {}) =>
      cadence.select(frameAt({ nowMs, ...overrides }));

    expect(at(0)).toBe(true);
    expect(at(50, { moved: true })).toBe(false);
    expect(cadence.pending()).toBe(true);
    expect(at(130)).toBe(true);
    expect(at(400)).toBe(false);
    expect(at(420, { moved: true, view: { x: 0, y: 0, z: 1.05 } })).toBe(true);
    expect(at(440, { moved: true, view: { x: 0, y: 0, z: 1.06 } })).toBe(false);
    expect(at(600, { view: { x: 0, y: 0, z: 1.06 } })).toBe(true);
    expect(at(800, { introMs: INTRO_END_MS + 400 })).toBe(true);
    expect(at(860, { introMs: INTRO_END_MS + 400 })).toBe(false);
    expect(at(1000, { introMs: INTRO_END_MS + 500 })).toBe(false);
  });
});
