import type { MapFocusFrame } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { MapPaint } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BAND_MINE, BAND_SELF, BAND_UNEXPLORED, NODE_TYPES } from "#model/constants.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { bundleWidth, clusterDensity, clusterScale, createLod } from "./lod";
import { restingLook } from "./look";

interface TestNode {
  readonly band: number;
  readonly x: number;
  readonly salience: number;
}

interface PaintOptions {
  readonly scene: PassportScene;
  readonly z?: number;
  readonly introMs?: number;
  readonly focus?: MapFocusFrame;
}

const VIEWPORT = { width: 1000, height: 800 };

const FIT = 300;

const PROJECT = NODE_TYPES.indexOf("project");

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const BASE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const sceneOf = (nodes: readonly TestNode[]): PassportScene => ({
  ...BASE,
  count: nodes.length,
  selfIndex: 0,
  band: Uint8Array.from(nodes, ({ band }) => band),
  type: Uint8Array.from(nodes, () => PROJECT),
  salience: Float32Array.from(nodes, ({ salience }) => salience),
  world: {
    ...BASE.world,
    x: Float32Array.from(nodes, ({ x }) => x),
    y: new Float32Array(nodes.length),
    landAtMs: new Float32Array(nodes.length),
    mine: Uint32Array.from(
      Array.from(nodes.keys()).filter((index) => nodes[index].band === BAND_MINE),
    ),
    others: Uint32Array.from(
      Array.from(nodes.keys()).filter((index) => nodes[index].band !== BAND_SELF),
    ),
    priority: Uint32Array.from(
      Array.from(nodes.keys()).filter((index) => nodes[index].band !== BAND_SELF),
    ),
  },
});

const paintOf = ({ scene, z = 1, introMs = REDUCED_INTRO_MS, focus = NO_FOCUS }: PaintOptions) => {
  const scale = FIT * z;

  return {
    ctx: recordingContext().ctx,
    scene,
    theme: PASSPORT_THEMES.dark,
    dark: true,
    frame: {
      view: { x: 0, y: 0, z },
      fit: FIT,
      nowMs: 0,
      dtMs: 16,
      introMs,
      zoomVelocity: 0,
      moved: false,
      focus,
      look: restingLook(scene.world.territories.length),
    },
    viewport: VIEWPORT,
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx: VIEWPORT.width / 2,
    cy: VIEWPORT.height / 2,
    sx: (x) => VIEWPORT.width / 2 + x * scale,
    sy: (y) => VIEWPORT.height / 2 + y * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  } satisfies MapPaint;
};

const stepOf = (options: PaintOptions) => createLod(options.scene).step(paintOf(options));

const CHAIN = sceneOf([
  { band: BAND_SELF, x: 0, salience: 1 },
  { band: BAND_UNEXPLORED, x: -0.5, salience: 0.9 },
  { band: BAND_UNEXPLORED, x: -0.495, salience: 0.5 },
  { band: BAND_UNEXPLORED, x: -0.49, salience: 0.1 },
]);

const PAIRS = sceneOf([
  { band: BAND_SELF, x: 0, salience: 1 },
  { band: BAND_MINE, x: 0.4, salience: 0.9 },
  { band: BAND_MINE, x: 0.43, salience: 0.2 },
  { band: BAND_MINE, x: 2.6, salience: 0.9 },
  { band: BAND_MINE, x: 2.7, salience: 0.2 },
]);

describe("createLod", () => {
  it("folds a chain of overlapping nodes into the most salient one", () => {
    const { show, weight } = stepOf({ scene: CHAIN });

    expect(Array.from(show.subarray(1))).toEqual([1, 0, 0]);
    expect(weight[1]).toBeCloseTo(3, 6);
  });

  it("separates the chain again as the zoom makes room", () => {
    const { show, weight } = stepOf({ scene: CHAIN, z: 16 });

    expect(Array.from(show.subarray(1))).toEqual([1, 1, 1]);
    expect(weight[1]).toBeCloseTo(1, 6);
  });

  it("folds links before nodes, so a near pair keeps both nodes but bundles one link", () => {
    const { show, linkShow, linkWeight } = stepOf({ scene: PAIRS });

    expect(show[2]).toBe(1);
    expect(linkShow[2]).toBe(0);
    expect(linkWeight[1]).toBeCloseTo(2, 6);
  });

  it("asks links to off-screen nodes for more room the further out they are", () => {
    const { show, linkShow } = stepOf({ scene: PAIRS });

    expect(show[4]).toBe(1);
    expect(linkShow[4]).toBe(0);
    expect(stepOf({ scene: PAIRS, z: 0.6 }).linkShow[4]).toBe(1);
  });

  it("keeps a landed node on its own until the node it folds into has landed", () => {
    const scene = sceneOf([
      { band: BAND_SELF, x: 0, salience: 1 },
      { band: BAND_MINE, x: 0.4, salience: 0.9 },
      { band: BAND_MINE, x: 0.401, salience: 0.2 },
    ]);
    const landing = {
      ...scene,
      world: { ...scene.world, landAtMs: Float32Array.of(0, 3000, 1000) },
    };
    const early = stepOf({ scene: landing, introMs: 1700 });
    const settled = stepOf({ scene: landing });

    expect([early.show[2], early.linkShow[2], early.weight[1]]).toEqual([1, 1, 0]);
    expect([settled.show[2], settled.linkShow[2]]).toEqual([0, 0]);
    expect(settled.weight[1]).toBeCloseTo(2, 6);
  });

  it("weighs your nodes by their arrival and everything else by one", () => {
    const { weight } = stepOf({ scene: CHAIN, introMs: 0 });

    expect(weight[1]).toBeCloseTo(3, 6);
    expect(stepOf({ scene: PAIRS, introMs: 0 }).linkWeight[1]).toBe(0);
  });

  it("lets the focused node and the nodes it keeps out as the focus eases in", () => {
    const focusAt = (amount: number) => ({
      shown: 3,
      amount,
      keep: Uint8Array.of(0, 0, 1, 1),
      sinceMs: 0,
    });
    const easing = stepOf({ scene: CHAIN, focus: focusAt(0.3) });
    const focused = stepOf({ scene: CHAIN, focus: focusAt(1) });

    expect(Array.from(easing.show.subarray(1))).toEqual(
      [1, 0.3, 0.3].map((value) => expect.closeTo(value, 6)),
    );
    expect(easing.weight[1]).toBeCloseTo(1 + 0.7 * (1 + 0.7), 5);
    expect(Array.from(focused.show.subarray(1))).toEqual([1, 1, 1]);
    expect(focused.weight[1]).toBeCloseTo(1, 6);
  });
});

describe("cluster growth", () => {
  it("leaves a lone node alone and grows by doublings up to a cap", () => {
    expect([clusterScale(1), clusterDensity(1), bundleWidth(1)]).toEqual([1, 1, 1]);
    expect(clusterScale(4)).toBeCloseTo(1.32, 6);
    expect(clusterDensity(4)).toBeCloseTo(1.36, 6);
    expect(bundleWidth(4)).toBeCloseTo(1.6, 6);
    expect([clusterScale(1e9), clusterDensity(1e9), bundleWidth(1e9)]).toEqual([1.9, 2, 2.6]);
  });
});
