import type { MapFocusFrame, MapView } from "#render/frame.ts";
import type { MapPaint } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { drawConnections } from "./connections";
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

interface PaintSetup {
  readonly introMs: number;
  readonly view?: MapView;
  readonly focus?: MapFocusFrame;
  readonly dark?: boolean;
}

const paintOf = ({
  introMs,
  view = { x: 0, y: 0, z: 1 },
  focus = NO_FOCUS,
  dark = true,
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

  return { paint, recording, target };
};

const salienceWidth = (index: number) => 0.7 + 0.6 * Math.sqrt(SCENE.salience[index]);

const precededBy = (recording: ReturnType<typeof recordingContext>, method: string) =>
  recording.calls.flatMap((call, at) =>
    call.method === method ? [{ call, before: recording.calls[at - 1] }] : [],
  );

describe("drawConnections", () => {
  it("draws nothing before a connection lands", () => {
    const { paint, recording, target } = paintOf({ introMs: LAND_MS });

    drawConnections(paint, { target });

    expect(recording.callsOf("stroke")).toHaveLength(0);
    expect(recording.callsOf("fill")).toHaveLength(0);
  });

  it("pops each connection out with a travelling head at full flash", () => {
    const { paint, recording, target } = paintOf({ introMs: LAND_MS + 160 });

    drawConnections(paint, { target });

    const curves = recording.callsOf("quadraticCurveTo");
    const heads = precededBy(recording, "fill");
    const strokes = recording.callsOf("stroke");

    expect(strokes.map((call) => call.state.globalAlpha)).toEqual([0.65, 0.65]);
    expect(strokes[0].state.lineWidth).toBeCloseTo(1.4 * salienceWidth(FIRST), 6);
    expect(heads).toHaveLength(2);
    heads.forEach(({ call, before }, at) => {
      const end = target([FIRST, SECOND][at]);

      expect(call.state.globalAlpha).toBe(1);
      expect(before.method).toBe("arc");
      expect(before.args.slice(0, 3)).toEqual([...curves[at].args.slice(2), 2.4]);
      expect(
        Math.hypot(Number(before.args[0]) - end.x, Number(before.args[1]) - end.y),
      ).toBeGreaterThan(1);
    });
  });

  it("lands with a ripple that fades as it grows", () => {
    const { paint, recording, target } = paintOf({ introMs: LAND_MS + 320 + 260 });

    drawConnections(paint, { target });

    const ripples = precededBy(recording, "stroke").filter(
      ({ call }) => call.state.lineWidth === 1.2,
    );
    const end = target(FIRST);

    expect(recording.callsOf("fill")).toHaveLength(0);
    expect(ripples).toHaveLength(2);
    expect(ripples[0].call.state.globalAlpha).toBeCloseTo(0.25, 6);
    expect(ripples[0].before.args.slice(0, 3)).toEqual([end.x, end.y, 4 + 16 * 0.875]);
  });

  it.each([
    [true, 1, 0.2],
    [false, 1, 0.14],
    [true, 6, 0.2 * 0.35],
  ])("rests at a faint alpha (dark %s, zoom %s)", (dark, z, alpha) => {
    const { paint, recording, target } = paintOf({ introMs: 1e9, dark, view: { x: 0, y: 0, z } });

    drawConnections(paint, { target });

    const strokes = recording.callsOf("stroke");

    expect(strokes.length).toBeGreaterThan(0);
    expect(strokes.length).toBeLessThanOrEqual(2);
    expect(recording.callsOf("moveTo")).toHaveLength(2);
    expect(strokes.every((call) => Math.abs(call.state.globalAlpha - alpha) < 1e-6)).toBe(true);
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
      const { paint, recording, target } = paintOf({ introMs: 1e9, focus });

      drawConnections(paint, { target });

      const strokes = recording.callsOf("stroke");
      const focused = strokes[strokes.length - 1];

      expect(strokes).toHaveLength(2);
      expect(focused.state.globalAlpha).toBeCloseTo(lifted, 6);
      expect(focused.state.lineWidth).toBeCloseTo(widen * 0.8 * salienceWidth(FIRST), 6);
      expect(strokes[0].state.globalAlpha).toBeCloseTo(dimmed, 6);
    },
  );

  it("dims every connection when the focus is not one of yours", () => {
    const focus = { shown: SCENE.selfIndex, amount: 1, keep: null, sinceMs: 0 };
    const { paint, recording, target } = paintOf({ introMs: 1e9, focus });

    drawConnections(paint, { target });

    expect(
      recording.callsOf("stroke").every((call) => Math.abs(call.state.globalAlpha - 0.07) < 1e-6),
    ).toBe(true);
  });

  it("skips targets inside the face", () => {
    const { paint, recording } = paintOf({ introMs: LAND_MS + 160 });

    drawConnections(paint, {
      target: () => ({ x: VIEWPORT.width / 2 + 10, y: VIEWPORT.height / 2 }),
    });

    expect(recording.callsOf("stroke")).toHaveLength(0);
  });
});
