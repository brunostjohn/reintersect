import type { MapFocusFrame, MapView } from "#render/frame.ts";
import type { LodFrame, MapPaint } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { drawConnections } from "./connections";
import { ALPHA_STEPS, alphaStep, createKeyedRuns } from "./keyedRuns";
import { bundleWidth } from "./lod";
import { restingLook } from "./look";

const VIEWPORT = { width: 1440, height: 900 };

const FIT = 300;

const BASE = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));

const [FIRST, SECOND] = BASE.world.mine;

const LAND_MS = 1000;

const landAtMs = BASE.world.landAtMs.map((value, index) =>
  index === FIRST || index === SECOND ? LAND_MS : value,
);

const SCENE = {
  ...BASE,
  world: { ...BASE.world, mine: Uint32Array.of(FIRST, SECOND), landAtMs },
};

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const quantized = (alpha: number) => alphaStep(alpha) / ALPHA_STEPS;

const lodOf = (overrides: Partial<Record<"show" | "weight", Record<number, number>>> = {}) => {
  const filled = (value: number, at: Record<number, number> = {}) =>
    Float32Array.from({ length: SCENE.count }, (_, index) => at[index] ?? value);

  return {
    radius: filled(1),
    show: filled(1),
    weight: filled(1),
    linkShow: filled(1, overrides.show),
    linkWeight: filled(1, overrides.weight),
  } satisfies LodFrame;
};

interface PaintSetup {
  readonly introMs: number;
  readonly view?: MapView;
  readonly focus?: MapFocusFrame;
  readonly dark?: boolean;
  readonly lod?: LodFrame;
}

const paintOf = ({
  introMs,
  view = { x: 0, y: 0, z: 1 },
  focus = NO_FOCUS,
  dark = true,
  lod = lodOf(),
}: PaintSetup) => {
  const recording = recordingContext();
  const scale = FIT * view.z;
  const sx = (x: number) => VIEWPORT.width / 2 + (x - view.x) * scale;
  const sy = (y: number) => VIEWPORT.height / 2 + (y - view.y) * scale;
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene: SCENE,
    theme: dark ? PASSPORT_THEMES.dark : PASSPORT_THEMES.light,
    dark,
    frame: {
      view,
      fit: FIT,
      nowMs: 0,
      dtMs: 16,
      introMs,
      zoomVelocity: 0,
      moved: false,
      focus,
      look: restingLook(SCENE.world.territories.length),
    },
    viewport: VIEWPORT,
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx: VIEWPORT.width / 2,
    cy: VIEWPORT.height / 2,
    sx,
    sy,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };
  const target = (index: number) => ({ x: sx(SCENE.world.x[index]), y: sy(SCENE.world.y[index]) });
  const draw = (at: (index: number) => { x: number; y: number } = target) =>
    drawConnections(paint, { target: at, lod, runs: createKeyedRuns() });

  return { paint, recording, target, draw };
};

const salienceWidth = (index: number) => 0.7 + 0.6 * Math.sqrt(SCENE.salience[index]);

describe("drawConnections", () => {
  it("draws nothing before a connection lands", () => {
    const { recording, draw } = paintOf({ introMs: LAND_MS });

    draw();

    expect(recording.callsOf("stroke")).toHaveLength(0);
    expect(recording.callsOf("fill")).toHaveLength(0);
  });

  it("pops each connection out with a travelling head at full flash, heads in one fill", () => {
    const { recording, target, draw } = paintOf({ introMs: LAND_MS + 160 });

    draw();

    const curves = recording.callsOf("quadraticCurveTo");
    const heads = recording.callsOf("arc");
    const strokes = recording.callsOf("stroke");
    const fills = recording.callsOf("fill");

    expect(curves).toHaveLength(2);
    expect(strokes.every((call) => call.state.globalAlpha === quantized(0.65))).toBe(true);
    expect(
      strokes.some((call) => Math.abs(call.state.lineWidth - 1.4 * salienceWidth(FIRST)) <= 0.025),
    ).toBe(true);
    expect(fills).toHaveLength(1);
    expect(fills[0].state.globalAlpha).toBe(1);
    expect(heads).toHaveLength(2);
    heads.forEach((head, at) => {
      const end = target([FIRST, SECOND][at]);
      const tip = curves.find(({ args }) => args[2] === head.args[0] && args[3] === head.args[1]);

      expect(tip).toBeDefined();
      expect(head.args[2]).toBe(2.4);
      expect(
        Math.hypot(Number(head.args[0]) - end.x, Number(head.args[1]) - end.y),
      ).toBeGreaterThan(1);
    });
  });

  it("lands with a ripple that fades as it grows", () => {
    const { recording, target, draw } = paintOf({ introMs: LAND_MS + 320 + 260 });

    draw();

    const ripples = recording.callsOf("arc");
    const end = target(FIRST);
    const rippleStroke = recording.callsOf("stroke").find((call) => call.state.lineWidth === 1.2);

    expect(recording.callsOf("fill")).toHaveLength(0);
    expect(ripples).toHaveLength(2);
    expect(rippleStroke?.state.globalAlpha).toBe(quantized(0.25));
    expect(ripples[0].args.slice(0, 3)).toEqual([end.x, end.y, 4 + 16 * 0.875]);
  });

  it.each([
    [true, 1, 0.2],
    [false, 1, 0.14],
    [true, 6, 0.2 * 0.35],
  ])("rests at a faint alpha (dark %s, zoom %s)", (dark, z, alpha) => {
    const { recording, draw } = paintOf({ introMs: 1e9, dark, view: { x: 0, y: 0, z } });

    draw();

    const strokes = recording.callsOf("stroke");

    expect(strokes.length).toBeGreaterThan(0);
    expect(strokes.length).toBeLessThanOrEqual(2);
    expect(recording.callsOf("moveTo")).toHaveLength(2);
    expect(strokes.every((call) => call.state.globalAlpha === quantized(alpha))).toBe(true);
    for (const call of strokes) {
      const offsets = [FIRST, SECOND].map((index) =>
        Math.abs(call.state.lineWidth - 0.8 * salienceWidth(index)),
      );

      expect(Math.min(...offsets)).toBeLessThanOrEqual(0.025);
    }
  });

  it.each([
    [1, 0.9, 2.2, 0.2 * 0.35],
    [0.5, 0.55, 1.6, 0.2 * 0.675],
  ])(
    "lifts the focused connection and dims the rest (focus %s)",
    (amount, lifted, widen, dimmed) => {
      const focus = { shown: FIRST, amount, keep: null, sinceMs: 0 };
      const { recording, draw } = paintOf({ introMs: 1e9, focus });

      draw();

      const strokes = recording.callsOf("stroke");
      const focused = strokes[strokes.length - 1];

      expect(strokes).toHaveLength(2);
      expect(focused.state.globalAlpha).toBeCloseTo(lifted, 6);
      expect(focused.state.lineWidth).toBeCloseTo(widen * 0.8 * salienceWidth(FIRST), 6);
      expect(strokes[0].state.globalAlpha).toBe(quantized(dimmed));
    },
  );

  it("dims every connection when the focus is not one of yours", () => {
    const focus = { shown: SCENE.selfIndex, amount: 1, keep: null, sinceMs: 0 };
    const { recording, draw } = paintOf({ introMs: 1e9, focus });

    draw();

    expect(
      recording.callsOf("stroke").every((call) => call.state.globalAlpha === quantized(0.07)),
    ).toBe(true);
  });

  it("skips targets inside the face", () => {
    const { recording, draw } = paintOf({ introMs: LAND_MS + 160 });

    draw(() => ({ x: VIEWPORT.width / 2 + 10, y: VIEWPORT.height / 2 }));

    expect(recording.callsOf("stroke")).toHaveLength(0);
  });

  it("fades a folding link and thickens it by what folds into it", () => {
    const lod = lodOf({ show: { [FIRST]: 0.5, [SECOND]: 0 }, weight: { [FIRST]: 4 } });
    const { recording, draw } = paintOf({ introMs: 1e9, lod });

    draw();

    const [stroke] = recording.callsOf("stroke");

    expect(recording.callsOf("moveTo")).toHaveLength(1);
    expect(stroke.state.globalAlpha).toBe(quantized(0.2 * 0.5));
    expect(
      Math.abs(stroke.state.lineWidth - 0.8 * salienceWidth(FIRST) * bundleWidth(4)),
    ).toBeLessThanOrEqual(0.025);
  });

  it("skips curves that never cross the screen", () => {
    const { recording, draw } = paintOf({ introMs: 1e9, view: { x: 3, y: 3, z: 6 } });

    draw();

    expect(recording.callsOf("stroke")).toHaveLength(0);
  });
});
