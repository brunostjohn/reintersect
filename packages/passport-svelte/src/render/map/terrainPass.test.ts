import type { ContourLevel, Terrain } from "#terrain/types.ts";
import type { MapPaint, TerrainPaths } from "./types";
import { afterAll, describe, expect, it, vi } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { EASE_OUT, smoothstep } from "./curves";
import { restingLook } from "./look";
import { createTerrainPaths, drawTerrain } from "./terrainPass";

class FakePath2D {
  readonly segments: number[][] = [];

  moveTo(x: number, y: number) {
    this.segments.push([x, y]);
  }

  lineTo(x: number, y: number) {
    this.segments.at(-1)?.push(x, y);
  }
}

vi.stubGlobal("Path2D", FakePath2D);

afterAll(() => {
  vi.unstubAllGlobals();
});

const THEME = PASSPORT_THEMES.light;

const FIT = 300;

const SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const levelAt = (k: number, x: number): ContourLevel => ({
  level: 0.1 * (k + 1),
  k,
  segments: Float32Array.of(x, 0, x, 1, x + 1, 0, x + 1, 1),
});

const TERRAIN: Terrain = {
  mine: [levelAt(0, 100), levelAt(1, 110)],
  rest: [levelAt(0, 200), levelAt(1, 210), levelAt(2, 220)],
  growth: Array.from({ length: 8 }, (_, step) => [
    levelAt(0, 10 * step),
    levelAt(1, 10 * step + 5),
  ]),
  peaks: [],
};

const PATHS = createTerrainPaths(TERRAIN);

const paintAt = (introMs: number, z = 1) => {
  const recording = recordingContext();
  const scale = FIT * z;
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene: SCENE,
    theme: THEME,
    dark: false,
    frame: {
      view: { x: 0, y: 0, z },
      fit: FIT,
      nowMs: 0,
      dtMs: 16,
      introMs,
      zoomVelocity: 0,
      moved: false,
      focus: { shown: null, amount: 0, keep: null, sinceMs: 0 },
      look: restingLook(SCENE.world.territories.length),
    },
    viewport: { width: 1000, height: 800 },
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx: 500,
    cy: 400,
    sx: (x) => 500 + x * scale,
    sy: (y) => 400 + y * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  drawTerrain(paint, PATHS);

  return recording;
};

const strokesOf = (recording: ReturnType<typeof recordingContext>, colour: string) =>
  recording
    .callsOf("stroke")
    .filter(({ state }) => state.strokeStyle === colour)
    .map(({ args, state }) => ({
      path: args[0],
      alpha: state.globalAlpha,
      width: state.lineWidth,
    }));

const violet = (paths: TerrainPaths["mine"], alpha: number, scale = FIT) =>
  paths.map(({ k, path }) => ({
    path,
    alpha: expect.closeTo(alpha * (0.4 + 0.12 * k), 9),
    width: expect.closeTo((0.9 + 0.25 * k) / scale, 9),
  }));

const easeOutInverse = (target: number) => {
  const search = (from: number, to: number, depth: number): number => {
    const middle = (from + to) / 2;

    if (depth === 0) return middle;

    return EASE_OUT(middle) < target
      ? search(middle, to, depth - 1)
      : search(from, middle, depth - 1);
  };

  return search(0, 1, 48);
};

describe("createTerrainPaths", () => {
  it("builds one path per level with a moveTo and lineTo per segment", () => {
    expect(PATHS.rest.map(({ k }) => k)).toEqual([0, 1, 2]);
    expect(PATHS.growth).toHaveLength(8);
    expect(PATHS.growth.every((levels) => levels.length === 2)).toBe(true);
    expect((PATHS.rest[1].path as unknown as FakePath2D).segments).toEqual([
      [210, 0, 210, 1],
      [211, 0, 211, 1],
    ]);
  });
});

describe("drawTerrain", () => {
  it("clips the grey contours to the entry reveal circle around you", () => {
    const recording = paintAt(600);

    expect(recording.calls.map(({ method }) => method)).toEqual([
      "save",
      "translate",
      "scale",
      "save",
      "beginPath",
      "arc",
      "clip",
      "stroke",
      "stroke",
      "stroke",
      "restore",
      "restore",
    ]);
    expect(recording.callsOf("translate")[0].args).toEqual([500, 400]);
    expect(recording.callsOf("scale")[0].args).toEqual([FIT, FIT]);
    expect(recording.callsOf("arc")[0].args).toEqual([
      0,
      0,
      EASE_OUT(450 / 900) * 1.15,
      0,
      Math.PI * 2,
    ]);
  });

  it("drops the clip once the reveal reaches 1.15", () => {
    expect(paintAt(1050).callsOf("clip")).toHaveLength(0);
    expect(paintAt(REDUCED_INTRO_MS).callsOf("clip")).toHaveLength(0);
  });

  it("strokes grey contours at hairline widths that fade as you zoom in", () => {
    const grey = (z: number) =>
      PATHS.rest.map(({ k, path }) => ({
        path,
        alpha: expect.closeTo(
          (1 - 0.75 * smoothstep({ from: 2, to: 3.6, x: z })) * (0.35 + 0.12 * k),
          9,
        ),
        width: expect.closeTo(0.9 / (FIT * z), 9),
      }));

    expect(strokesOf(paintAt(REDUCED_INTRO_MS), THEME.grey)).toEqual(grey(1));
    expect(strokesOf(paintAt(REDUCED_INTRO_MS, 4), THEME.grey)).toEqual(grey(4));
    expect(strokesOf(paintAt(REDUCED_INTRO_MS, 4), THEME.yours)).toEqual(
      violet(PATHS.mine, 0.25, FIT * 4),
    );
  });

  it("shows no violet terrain before your hills start growing", () => {
    expect(strokesOf(paintAt(1120), THEME.yours)).toEqual([]);
  });

  it("crossfades growth snapshots without a dip: both at 0.75 halfway through a step", () => {
    const halfway = 1120 + (3000 * 2.5) / 8;

    expect(strokesOf(paintAt(halfway), THEME.yours)).toEqual([
      ...violet(PATHS.growth[1], 0.75),
      ...violet(PATHS.growth[2], 0.75),
    ]);

    for (const f of [0.1, 0.3, 0.7, 0.9]) {
      const [outgoing, , incoming] = strokesOf(paintAt(1120 + (3000 * (2 + f)) / 8), THEME.yours);

      expect(outgoing.alpha).toBeCloseTo((1 - f * f) * 0.4, 6);
      expect(incoming.alpha).toBeCloseTo((1 - (1 - f) * (1 - f)) * 0.4, 6);
      expect(Math.max(outgoing.alpha, incoming.alpha)).toBeGreaterThanOrEqual(0.75 * 0.4);
    }
  });

  it("hands the last snapshot over to the final terrain with the same curve", () => {
    const halfway = 4120 + 300 * easeOutInverse(0.5);
    const settle = EASE_OUT((halfway - 4120) / 300);

    expect(settle).toBeCloseTo(0.5, 3);
    expect(1 - settle * settle).toBeCloseTo(0.75, 3);
    expect(1 - (1 - settle) * (1 - settle)).toBeCloseTo(0.75, 3);
    expect(strokesOf(paintAt(halfway), THEME.yours)).toEqual([
      ...violet(PATHS.growth[7], 1 - settle * settle),
      ...violet(PATHS.mine, 1 - (1 - settle) * (1 - settle)),
    ]);
    expect(strokesOf(paintAt(REDUCED_INTRO_MS), THEME.yours)).toEqual(violet(PATHS.mine, 1));
  });
});
