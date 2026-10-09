import type { MapFrame, MapLook } from "#render/frame.ts";
import type { MapPaint } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { INTRO_END_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { restingLook } from "./look";
import { RING_RADIUS } from "./ring";
import { createRingSprites } from "./ringSprites";

const VIEWPORT = { width: 1200, height: 800 };

const FIT = 300;

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const HALF = RING_RADIUS * FIT + 39;

interface GradientStub {
  readonly args: readonly unknown[];
  readonly stops: [number, string][];
  readonly addColorStop: (offset: number, color: string) => void;
}

const gradientContext = () => {
  const recording = recordingContext();
  const gradients: GradientStub[] = [];
  const ctx = new Proxy(recording.ctx, {
    get: (target, key) => {
      const value: unknown = Reflect.get(target, key);

      if (key !== "createRadialGradient" || typeof value !== "function") return value;

      return (...args: unknown[]) => {
        value(...args);

        const stops: [number, string][] = [];
        const gradient = {
          args,
          stops,
          addColorStop: (offset: number, color: string) => {
            stops.push([offset, color]);
          },
        };

        gradients.push(gradient);

        return gradient;
      };
    },
  });

  return { ...recording, ctx, gradients };
};

type Recorded = ReturnType<typeof gradientContext>;

interface Surface {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;
  readonly recording: Recorded;
}

const surfaceFactory = () => {
  const surfaces: Surface[] = [];
  const createSurface = (width: number, height: number) => {
    const recording = gradientContext();
    const canvas = { width, height, label: `surface-${surfaces.length}` };
    const surface = { width, height, canvas: canvas as unknown as HTMLCanvasElement, recording };

    surfaces.push(surface);

    return { canvas: surface.canvas, ctx: recording.ctx };
  };

  return { surfaces, createSurface };
};

interface PaintSetup {
  readonly frame?: Partial<MapFrame>;
  readonly dark?: boolean;
  readonly dpr?: number;
  readonly viewport?: MapPaint["viewport"];
  readonly look?: Partial<MapLook>;
}

const paintOf = ({
  frame = {},
  dark = true,
  dpr = 2,
  viewport = VIEWPORT,
  look = {},
}: PaintSetup = {}) => {
  const recording = gradientContext();
  const view = frame.view ?? { x: 0, y: 0, z: 1 };
  const fit = frame.fit ?? FIT;
  const scale = fit * view.z;
  const cx = viewport.width / 2 + (look.offsetX ?? 0);
  const cy = viewport.height / 2 + (look.offsetY ?? 0);
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene: SCENE,
    theme: dark ? PASSPORT_THEMES.dark : PASSPORT_THEMES.light,
    dark,
    frame: {
      view,
      fit,
      nowMs: 0,
      dtMs: 16,
      introMs: INTRO_END_MS,
      zoomVelocity: 0,
      moved: false,
      focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
      look: { ...restingLook(SCENE.world.territories.length), ...look },
      ...frame,
    },
    viewport,
    dpr,
    backingDpr: 1.25,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx,
    cy,
    sx: (x) => cx + (x - view.x) * scale,
    sy: (y) => cy + (y - view.y) * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  return { paint, recording };
};

const builtSprites = (levels = 4) => {
  const factory = surfaceFactory();
  const sprites = createRingSprites({ createSurface: factory.createSurface });
  const { paint } = paintOf();

  Array.from({ length: levels }, () => sprites.pump(paint));

  return { ...factory, sprites };
};

const ZOOMED = { view: { x: 0, y: 0, z: 2 } };

const ON_RING = { view: { x: RING_RADIUS, y: 0, z: 2 } };

const softImages = (surfaces: readonly Surface[], levels: number) =>
  surfaces[levels].recording.callsOf("drawImage").map((call) => ({
    level: surfaces.findIndex((surface) => surface.canvas === call.args[0]),
    alpha: call.state.globalAlpha,
    args: call.args.slice(1),
  }));

describe("pump", () => {
  it("builds nothing before the entry ends", () => {
    const { surfaces, createSurface } = surfaceFactory();
    const sprites = createRingSprites({ createSurface });
    const { paint } = paintOf({ frame: { introMs: INTRO_END_MS - 1 } });

    expect(sprites.pump(paint)).toBe(false);
    expect(surfaces).toHaveLength(0);
    expect(sprites.draw(paint, { softAlpha: 1, sharpAlpha: 1, blurPx: 4 })).toBe(false);
  });

  it("builds one level per pump at full then half resolution", () => {
    const { surfaces, createSurface } = surfaceFactory();
    const sprites = createRingSprites({ createSurface });
    const { paint } = paintOf();

    expect([1, 2, 3, 4, 5].map(() => sprites.pump(paint))).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(surfaces.map(({ width }) => width)).toEqual([
      Math.ceil(2 * HALF * 2),
      Math.ceil(2 * HALF),
      Math.ceil(2 * HALF),
      Math.ceil(2 * HALF),
    ]);
  });

  it("blurs with a shadow cast back from off the sprite", () => {
    const { surfaces } = builtSprites();

    [0, 2, 4, 7].forEach((blur, level) => {
      const { recording, width } = surfaces[level];
      const resolution = level === 0 ? 2 : 1;
      const shift = level === 0 ? 0 : width;
      const strokes = recording.callsOf("stroke");

      expect(recording.callsOf("setTransform")[0].args).toEqual([
        resolution,
        0,
        0,
        resolution,
        shift,
        shift,
      ]);
      expect(strokes.length).toBeGreaterThan(0);
      expect(recording.touched.has("shadowBlur")).toBe(blur > 0);
      for (const call of blur > 0 ? strokes : []) {
        expect(call.state).toMatchObject({
          shadowBlur: 2 * blur * resolution,
          shadowOffsetX: -width,
          shadowOffsetY: -width,
          shadowColor: call.state.strokeStyle,
        });
      }
    });
  });

  it.each<[string, PaintSetup]>([
    ["theme", { dark: false }],
    ["fit", { frame: { fit: 320 } }],
    ["pixel ratio", { dpr: 3 }],
  ])("rebuilds from level 0 when the %s changes", (_, setup) => {
    const { surfaces, sprites } = builtSprites();
    const { paint } = paintOf(setup);

    expect(sprites.pump(paint)).toBe(true);
    expect(surfaces).toHaveLength(5);

    sprites.draw(paintOf({ ...setup, frame: { ...setup.frame, ...ZOOMED } }).paint, {
      softAlpha: 1,
      sharpAlpha: 0,
      blurPx: 16,
    });

    expect(softImages(surfaces, 5).map(({ level }) => level)).toEqual([4]);
  });
});

describe("draw", () => {
  it("crossfades the two nearest levels", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint } = paintOf({ frame: ZOOMED });

    expect(sprites.draw(paint, { softAlpha: 1, sharpAlpha: 0, blurPx: 6 })).toBe(true);

    const images = softImages(surfaces, 4);
    const left = VIEWPORT.width / 2 - HALF * 2;
    const top = VIEWPORT.height / 2 - HALF * 2;

    expect(images.map(({ level, alpha }) => [level, alpha])).toEqual([
      [1, 0.5],
      [2, 0.5],
    ]);
    expect(images[0].args).toEqual([left, top, 4 * HALF, 4 * HALF]);
  });

  it.each<[number, readonly (readonly [number, number])[]]>([
    [
      6.5,
      [
        [2, 1 / 6],
        [3, 5 / 6],
      ],
    ],
    [7, [[3, 1]]],
    [9, [[3, 1]]],
    [0, [[0, 1]]],
  ])("uses level 7 alone only at %s and beyond", (need, expected) => {
    const { surfaces, sprites } = builtSprites();
    const { paint } = paintOf({ frame: ZOOMED });

    sprites.draw(paint, { softAlpha: 1, sharpAlpha: 0, blurPx: need * 2 });

    const images = softImages(surfaces, 4);

    expect(images).toHaveLength(expected.length);
    images.forEach(({ level, alpha }, at) => {
      expect(level).toBe(expected[at][0]);
      expect(alpha).toBeCloseTo(expected[at][1], 6);
    });
  });

  it("falls back to the nearest built level", () => {
    const { surfaces, sprites } = builtSprites(2);
    const { paint } = paintOf({ frame: ZOOMED });

    sprites.draw(paint, { softAlpha: 1, sharpAlpha: 0, blurPx: 10 });

    expect(softImages(surfaces, 2).map(({ level, alpha }) => [level, alpha])).toEqual([[1, 1]]);
  });

  it("masks the soft layer outside and the sharp layer inside with destination-in", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint, recording } = paintOf({ frame: ON_RING });
    const reach = Math.min(VIEWPORT.width, VIEWPORT.height);

    sprites.draw(paint, { softAlpha: 0.6, sharpAlpha: 0.4, blurPx: 6 });

    const [soft, sharp] = [surfaces[4], surfaces[5]];

    expect([soft.width, soft.height]).toEqual([750, 500]);
    expect([sharp.width, sharp.height]).toEqual([1500, 1000]);
    for (const [layer, stops] of [
      [
        soft,
        [
          [0, "rgba(0,0,0,0)"],
          [1, "rgba(0,0,0,1)"],
        ],
      ],
      [
        sharp,
        [
          [0, "rgba(0,0,0,1)"],
          [1, "rgba(0,0,0,0)"],
        ],
      ],
    ] as const) {
      const [mask] = layer.recording.callsOf("fillRect");

      expect(layer.recording.gradients[0].args).toEqual([
        600,
        400,
        reach * 0.16,
        600,
        400,
        reach * 0.5,
      ]);
      expect(layer.recording.gradients[0].stops).toEqual(stops);
      expect(mask.state.globalCompositeOperation).toBe("destination-in");
      expect(mask.state.fillStyle).toBe(layer.recording.gradients[0]);
    }
    expect(
      recording.callsOf("drawImage").map((call) => [call.args[0], call.state.globalAlpha]),
    ).toEqual([
      [soft.canvas, 0.6],
      [sharp.canvas, 0.4],
    ]);
  });

  it("centres both masks on the offset frame centre", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint } = paintOf({ frame: ON_RING, look: { offsetX: 180, offsetY: -30 } });
    const reach = Math.min(VIEWPORT.width, VIEWPORT.height);

    sprites.draw(paint, { softAlpha: 1, sharpAlpha: 1, blurPx: 6 });

    for (const layer of [surfaces[4], surfaces[5]]) {
      expect(layer.recording.gradients[0].args).toEqual([
        780,
        370,
        reach * 0.16,
        780,
        370,
        reach * 0.5,
      ]);
    }
    expect(softImages(surfaces, 4)[0].args.slice(0, 2)).toEqual([
      780 - RING_RADIUS * FIT * 2 - HALF * 2,
      370 - HALF * 2,
    ]);
  });

  it("fades the sharp arcs by emphasis and leaves the soft sprites whole", () => {
    const { surfaces, sprites } = builtSprites();
    const ringEmphasis = Float32Array.from(SCENE.world.territories, (_, slot) =>
      slot === 0 ? 1 : 0.2,
    );
    const { paint } = paintOf({ frame: ON_RING, look: { ringEmphasis } });

    sprites.draw(paint, { softAlpha: 1, sharpAlpha: 1, blurPx: 6 });

    const sharpAlphas = surfaces[5].recording
      .callsOf("stroke")
      .map(({ state }) => state.globalAlpha);

    expect(sharpAlphas).toContain(1);
    expect(sharpAlphas).toContainEqual(expect.closeTo(0.2, 6));
    expect(sharpAlphas.every((alpha) => alpha === 1 || Math.abs(alpha - 0.2) < 1e-6)).toBe(true);
    expect(softImages(surfaces, 4).map(({ alpha }) => alpha)).toEqual([0.5, 0.5]);
  });

  it("caps the sharp violet width at 2.2x zoom", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint } = paintOf({ frame: { view: { x: RING_RADIUS, y: 0, z: 4 } } });

    sprites.draw(paint, { softAlpha: 0, sharpAlpha: 1, blurPx: 16 });

    const sharp = surfaces[5].recording;
    const strokes = sharp.callsOf("stroke");
    const violet = strokes.filter((call) => call.state.strokeStyle === PASSPORT_THEMES.dark.yours);
    const territory = SCENE.world.territories.find((entry) => entry.mine > 0);
    const arcs = sharp.callsOf("arc");

    expect(territory).toBeDefined();
    expect(violet[0].state.lineWidth).toBeCloseTo(
      (2 + (26 * (territory?.mine ?? 0)) / SCENE.world.maxMine) * 2.2,
      5,
    );
    expect(arcs[0].args[2]).toBeCloseTo(RING_RADIUS * FIT * 4, 5);
    expect(
      strokes
        .filter((call) => call.state.strokeStyle === PASSPORT_THEMES.dark.hairline)
        .every((call) => call.state.lineWidth === 1.5),
    ).toBe(true);
  });

  it("skips the sharp layer while the ring sits outside the sharp focus", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint, recording } = paintOf({ frame: ZOOMED });

    sprites.draw(paint, { softAlpha: 0.6, sharpAlpha: 1, blurPx: 6 });

    expect(recording.callsOf("drawImage").map((call) => call.args[0])).toEqual([
      surfaces[4].canvas,
    ]);
    expect(surfaces[5].recording.callsOf("stroke")).toHaveLength(0);
  });

  it("reuses the layers until the backing size changes", () => {
    const { surfaces, sprites } = builtSprites();
    const depth = { softAlpha: 1, sharpAlpha: 1, blurPx: 6 };

    sprites.draw(paintOf({ frame: ZOOMED }).paint, depth);
    sprites.draw(paintOf({ frame: ZOOMED }).paint, depth);

    expect(surfaces).toHaveLength(6);

    sprites.draw(paintOf({ frame: ZOOMED, viewport: { width: 1000, height: 800 } }).paint, depth);

    expect(surfaces).toHaveLength(8);
  });

  it("never assigns filter on any context and keeps shadows off the frame", () => {
    const { surfaces, sprites } = builtSprites();
    const { paint, recording } = paintOf({ frame: ZOOMED });

    sprites.draw(paint, { softAlpha: 1, sharpAlpha: 1, blurPx: 6 });

    for (const touched of [
      recording.touched,
      ...surfaces.map((surface) => surface.recording.touched),
    ]) {
      expect(touched.has("filter")).toBe(false);
    }
    expect(recording.touched.has("shadowBlur")).toBe(false);
    expect(surfaces.slice(4).every((surface) => !surface.recording.touched.has("shadowBlur"))).toBe(
      true,
    );
  });

  it("forgets every level on clear", () => {
    const { sprites } = builtSprites();
    const { paint } = paintOf({ frame: ZOOMED });

    sprites.clear();

    expect(sprites.draw(paint, { softAlpha: 1, sharpAlpha: 1, blurPx: 6 })).toBe(false);
  });
});
