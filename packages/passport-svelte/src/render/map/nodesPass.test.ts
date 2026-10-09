import type { Viewport } from "#geometry/types.ts";
import type { MapFocusFrame } from "#render/frame.ts";
import type { PassportScene } from "#types.ts";
import type { LabelAnchor, LabelStore, MapPaint } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { NODE_TYPES, PERSON_TYPE_INDEX } from "#model/constants.ts";
import { REDUCED_INTRO_MS } from "#model/intro.ts";
import { toScene } from "#model/scene.ts";
import { recordingContext } from "#render/recordingContext.ts";
import { PASSPORT_THEMES } from "#render/theme.ts";
import { EASE_OUT, lerp } from "./curves";
import { restingLook } from "./look";
import { dotRadius, morphProgress, nodeRadius } from "./morph";
import { drawNodes } from "./nodesPass";

interface TestNode {
  readonly band: number;
  readonly type: number;
  readonly x: number;
  readonly y: number;
  readonly landAtMs: number;
}

interface PaintOptions {
  readonly scene?: PassportScene;
  readonly z?: number;
  readonly introMs?: number;
  readonly focus?: MapFocusFrame;
  readonly viewport?: Viewport;
}

const THEME = PASSPORT_THEMES.dark;

const VIEWPORT = { width: 1000, height: 800 };

const FIT = 300;

const SALIENCE = 0.25;

const PROJECT = NODE_TYPES.indexOf("project");

const DOCUMENT = NODE_TYPES.indexOf("document");

const NO_FOCUS: MapFocusFrame = { shown: null, amount: 0, keep: null, sinceMs: 0 };

const NODES: readonly TestNode[] = [
  { band: 0, type: PERSON_TYPE_INDEX, x: 0, y: 0, landAtMs: 0 },
  { band: 1, type: PERSON_TYPE_INDEX, x: 0.2, y: 0, landAtMs: 1000 },
  { band: 2, type: PROJECT, x: 0, y: 0.25, landAtMs: 0 },
  { band: 3, type: DOCUMENT, x: -0.3, y: 0, landAtMs: 0 },
  { band: 1, type: PROJECT, x: 0, y: -0.2, landAtMs: 2000 },
  { band: 3, type: DOCUMENT, x: 3, y: 0, landAtMs: 0 },
];

const BASE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const SCENE: PassportScene = {
  ...BASE,
  count: NODES.length,
  selfIndex: 0,
  band: Uint8Array.from(NODES, (node) => node.band),
  type: Uint8Array.from(NODES, (node) => node.type),
  salience: Float32Array.from(NODES, () => SALIENCE),
  world: {
    ...BASE.world,
    x: Float32Array.from(NODES, (node) => node.x),
    y: Float32Array.from(NODES, (node) => node.y),
    landAtMs: Float32Array.from(NODES, (node) => node.landAtMs),
    mine: Uint32Array.of(1, 4),
    others: Uint32Array.of(1, 2, 3, 4, 5),
    priority: Uint32Array.of(1, 4, 2, 3, 5),
  },
};

const LARGE = toScene(makePassportFixture(PASSPORT_FIXTURES.large));

const paintOf = ({
  scene = SCENE,
  z = 1,
  introMs = REDUCED_INTRO_MS,
  focus = NO_FOCUS,
  viewport = VIEWPORT,
}: PaintOptions) => {
  const recording = recordingContext();
  const scale = FIT * z;
  const anchors = new Map<string, LabelAnchor>();
  const labels: LabelStore = {
    clear: () => undefined,
    beginFrame: () => undefined,
    anchor: (key, anchor) => {
      anchors.set(key, anchor);
    },
    select: () => undefined,
    update: () => false,
    draw: () => undefined,
  };
  const paint: MapPaint = {
    ctx: recording.ctx,
    scene,
    theme: THEME,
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
    viewport,
    dpr: 2,
    backingDpr: 2,
    scale,
    faceR: 40,
    reducedMotion: false,
    cx: viewport.width / 2,
    cy: viewport.height / 2,
    sx: (x) => viewport.width / 2 + x * scale,
    sy: (y) => viewport.height / 2 + y * scale,
    textWidth: (text) => text.length * 6,
    createSurface: () => null,
  };

  return { paint, recording, anchors, visible: drawNodes(paint, { labels }) };
};

const paintsOf = (recording: ReturnType<typeof recordingContext>) =>
  recording.calls
    .filter(({ method }) => method === "fill" || method === "stroke")
    .map(({ method, state }) => ({
      method,
      colour: method === "fill" ? state.fillStyle : state.strokeStyle,
      alpha: expect.closeTo(state.globalAlpha, 9),
    }));

describe("drawNodes", () => {
  it("draws further out, then circles, then yours, skipping you and off-screen nodes", () => {
    const { visible } = paintOf({});

    expect(visible.map(({ index }) => index)).toEqual([3, 2, 4, 1]);
    expect(visible.map(({ x, y, r }) => [x, y, r])).toEqual(
      [
        [410, 400, dotRadius(3, SALIENCE)],
        [500, 475, dotRadius(2, SALIENCE)],
        [500, 340, dotRadius(1, SALIENCE)],
        [560, 400, dotRadius(1, SALIENCE)],
      ].map((row) => row.map((value) => expect.closeTo(value, 4))),
    );
  });

  it("paints yours violet, circles as grey 1.1px outlines and further out faint", () => {
    const { recording } = paintOf({});

    expect(paintsOf(recording)).toEqual([
      { method: "fill", colour: THEME.faint, alpha: expect.closeTo(0.25, 9) },
      { method: "stroke", colour: THEME.grey, alpha: expect.closeTo(0.25, 9) },
      { method: "fill", colour: THEME.yours, alpha: expect.closeTo(0.9, 9) },
    ]);
    expect(recording.callsOf("stroke")[0].state.lineWidth).toBe(1.1);
  });

  it("skips your nodes until they arrive, then grows them in from 0.6 scale", () => {
    expect(paintOf({ introMs: 1320 }).visible.map(({ index }) => index)).toEqual([3, 2]);

    const { visible, recording, anchors } = paintOf({ introMs: 1500 });
    const entry = EASE_OUT((1500 - 1000 - 320) / 260);

    expect(visible.map(({ index }) => index)).toEqual([3, 2, 1]);
    expect(visible[2].r).toBeCloseTo(dotRadius(1, SALIENCE) * lerp({ from: 0.6, to: 1, t: entry }));
    expect(anchors.get("n1")?.r).toBeCloseTo(dotRadius(1, SALIENCE));
    expect(paintsOf(recording).at(-1)).toEqual({
      method: "fill",
      colour: THEME.yours,
      alpha: expect.closeTo(0.9 * entry, 9),
    });
  });

  it("dims everything except the focused node and the nodes it keeps", () => {
    const focus = { shown: 1, amount: 0.5, keep: Uint8Array.of(0, 1, 1, 0, 0, 0), sinceMs: 0 };
    const dim = lerp({ from: 1, to: 0.28, t: 0.5 });

    expect(paintsOf(paintOf({ focus }).recording)).toEqual([
      { method: "fill", colour: THEME.faint, alpha: expect.closeTo(0.25 * dim, 9) },
      { method: "stroke", colour: THEME.grey, alpha: expect.closeTo(0.25, 9) },
      { method: "fill", colour: THEME.yours, alpha: expect.closeTo(0.9 * dim, 9) },
      { method: "fill", colour: THEME.yours, alpha: expect.closeTo(0.9, 9) },
    ]);
  });

  it("anchors labels at the resting radius and reports the drawn radius", () => {
    const z = 3;
    const { m } = morphProgress(z);
    const { anchors, visible } = paintOf({ z });
    const rest = (band: number, person: boolean) =>
      lerp({
        from: dotRadius(band, SALIENCE),
        to: nodeRadius({ band, person, salience: SALIENCE, z }),
        t: m,
      });

    expect([...anchors.keys()]).toEqual(["n3", "n2", "n4", "n1"]);
    expect(anchors.get("n1")).toEqual({
      x: expect.closeTo(680, 4),
      y: 400,
      r: expect.closeTo(rest(1, true), 6),
    });
    expect(anchors.get("n2")?.r).toBeCloseTo(rest(2, false), 6);
    expect(visible.map(({ r }) => r)).toEqual(
      [rest(3, false), rest(2, false), rest(1, false), rest(1, true)].map((r) =>
        expect.closeTo(r, 6),
      ),
    );
  });

  it("punches a ground-coloured dot into your people once the icon shows", () => {
    const { recording } = paintOf({ z: 4.6 });
    const dots = paintsOf(recording).filter(({ colour }) => colour === THEME.ground);

    expect(dots).toEqual([{ method: "fill", colour: THEME.ground, alpha: expect.closeTo(1, 9) }]);
    expect(paintsOf(paintOf({ z: 1 }).recording).map(({ colour }) => colour)).not.toContain(
      THEME.ground,
    );
  });

  it("batches the resting state into one path per band and paint style", () => {
    const flat = paintOf({ scene: LARGE });
    const icons = paintOf({ scene: LARGE, z: 3.5, viewport: { width: 4000, height: 4000 } });

    expect(flat.visible.length).toBeGreaterThan(3000);
    expect(flat.recording.callsOf("moveTo")).toHaveLength(flat.visible.length);
    expect(flat.recording.callsOf("beginPath")).toHaveLength(3);
    expect(flat.recording.callsOf("arc")).toHaveLength(0);
    expect(paintsOf(flat.recording).map(({ colour }) => colour)).toEqual([
      THEME.faint,
      THEME.grey,
      THEME.yours,
    ]);
    expect(paintsOf(icons.recording).map(({ colour }) => colour)).toEqual([
      THEME.faint,
      THEME.grey,
      THEME.yours,
      THEME.ground,
    ]);
  });

  it("keeps batching while a focus dims the map", () => {
    const keep = Uint8Array.from(LARGE.band.keys(), (index) => (index % 400 === 0 ? 1 : 0));
    const focus = { shown: 400, amount: 0.4, keep, sinceMs: 0 };
    const { recording } = paintOf({ scene: LARGE, focus });

    expect(paintsOf(recording).length).toBeLessThanOrEqual(2 * keep.filter(Boolean).length + 3);
  });
});
