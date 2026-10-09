import type { NavDirection, Point } from "./types";
import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { toScene } from "#model/scene.ts";
import { nextHitInDirection } from "./spatialNav";

interface NavNode {
  readonly x: number;
  readonly y: number;
  readonly salience?: number;
}

interface NavAtOptions {
  readonly nodes: ReadonlyArray<NavNode>;
  readonly from: number | null;
  readonly direction: NavDirection;
}

const NAV_CONE = 1.5;

const CAMERA = { tx: 200, ty: 200, s: 100 };

const VIEWPORT = { width: 400, height: 400 };

const ORIGIN = { x: 0, y: 0 };

const DIRECTIONS: ReadonlyArray<NavDirection> = ["left", "right", "up", "down"];

const onScreen = (camera: typeof CAMERA, { x, y }: Point) => ({
  x: camera.tx + camera.s * x,
  y: camera.ty - camera.s * y,
});

const hitAt = ({ nodes, from, direction }: NavAtOptions) =>
  nextHitInDirection({
    hits: nodes.map((node, index) => ({ index, ...onScreen(CAMERA, node), r: 4 })),
    salience: Float32Array.from(nodes, (node) => node.salience ?? 0),
    from,
    direction,
    viewport: VIEWPORT,
  });

describe("nextHitInDirection", () => {
  it("moves to the node straight ahead", () => {
    const nodes = [ORIGIN, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

    expect(hitAt({ nodes, from: 0, direction: "right" })).toBe(1);
    expect(hitAt({ nodes, from: 0, direction: "left" })).toBe(2);
    expect(hitAt({ nodes, from: 0, direction: "up" })).toBe(3);
    expect(hitAt({ nodes, from: 0, direction: "down" })).toBe(4);
  });

  it("only considers nodes inside the cone", () => {
    const nodes = [ORIGIN, { x: 0.5, y: 1 }];

    expect(hitAt({ nodes, from: 0, direction: "right" })).toBeNull();
    expect(hitAt({ nodes, from: 0, direction: "up" })).toBe(1);
  });

  it("ignores nodes behind", () => {
    const nodes = [ORIGIN, { x: -1, y: 0.2 }];

    expect(hitAt({ nodes, from: 0, direction: "right" })).toBeNull();
    expect(hitAt({ nodes, from: 0, direction: "left" })).toBe(1);
  });

  it("ignores nodes off screen", () => {
    expect(hitAt({ nodes: [ORIGIN, { x: 3, y: 0 }], from: 0, direction: "right" })).toBeNull();
  });

  it("returns null when there is nothing to move to", () => {
    for (const direction of DIRECTIONS) {
      expect(hitAt({ nodes: [ORIGIN], from: 0, direction })).toBeNull();
      expect(hitAt({ nodes: [], from: null, direction })).toBeNull();
    }
  });

  it("prefers the nearer, straighter node", () => {
    const nodes = [ORIGIN, { x: 1.5, y: 0 }, { x: 0.5, y: 0 }, { x: 0.6, y: 0.3 }];

    expect(hitAt({ nodes, from: 0, direction: "right" })).toBe(2);
  });

  it("lets salience pull focus toward a more important node", () => {
    const nodes = [ORIGIN, { x: 0.5, y: 0.3, salience: 0 }, { x: 1, y: 0, salience: 1 }];

    expect(hitAt({ nodes, from: 0, direction: "right" })).toBe(2);
  });

  it("starts from the viewport centre without a focus", () => {
    const nodes = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
    ];

    expect(hitAt({ nodes, from: null, direction: "down" })).toBe(0);
    expect(hitAt({ nodes, from: null, direction: "right" })).toBe(1);
  });

  it("starts from the viewport centre when the focus is not on screen", () => {
    const nodes = [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
    ];

    expect(hitAt({ nodes, from: 7, direction: "down" })).toBe(0);
    expect(hitAt({ nodes, from: 7, direction: "right" })).toBe(1);
  });

  it("stays inside the cone on screen for a real map", () => {
    const scene = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
    const viewport = { width: 1440, height: 900 };
    const camera = { tx: 720, ty: 442, s: 344 };
    const hits = Array.from(scene.salience, (_, index) => ({
      index,
      ...onScreen(camera, { x: scene.world.x[index], y: scene.world.y[index] }),
      r: 4,
    }));
    const origin = hits[scene.selfIndex];

    const picks = DIRECTIONS.map((direction) => {
      const next = nextHitInDirection({
        hits,
        salience: scene.salience,
        from: scene.selfIndex,
        direction,
        viewport,
      });

      if (next === null) return next;

      const target = hits[next];
      const dx = target.x - origin.x;
      const dy = target.y - origin.y;
      const along = { left: -dx, right: dx, up: -dy, down: dy }[direction];
      const perp = direction === "left" || direction === "right" ? Math.abs(dy) : Math.abs(dx);

      expect(along).toBeGreaterThan(0);
      expect(perp).toBeLessThanOrEqual(NAV_CONE * along);
      expect(target.x).toBeGreaterThanOrEqual(0);
      expect(target.x).toBeLessThanOrEqual(viewport.width);

      return next;
    });

    expect(picks.every((pick) => pick !== null)).toBe(true);
  });

  it("returns node indices and reads salience by node index", () => {
    const salience = Float32Array.from({ length: 13 }, (_, index) => (index === 12 ? 1 : 0));
    const hits = [
      { index: 12, x: 290, y: 200, r: 4 },
      { index: 3, x: 260, y: 200, r: 4 },
      { index: 5, x: 200, y: 200, r: 4 },
    ];

    expect(
      nextHitInDirection({ hits, salience, from: 5, direction: "right", viewport: VIEWPORT }),
    ).toBe(12);
    expect(
      nextHitInDirection({
        hits,
        salience: new Float32Array(13),
        from: 5,
        direction: "right",
        viewport: VIEWPORT,
      }),
    ).toBe(3);
  });
});
