import { describe, expect, it } from "vitest";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { buildClusters } from "./clusters";
import { BAND_CIRCLES, BAND_MINE, BAND_SELF } from "./constants";
import { toScene } from "./scene";

interface TestNode {
  readonly band: number;
  readonly x: number;
  readonly y: number;
}

const sceneOf = (nodes: readonly TestNode[]) => ({
  count: nodes.length,
  band: Uint8Array.from(nodes, ({ band }) => band),
  world: {
    ...toScene(makePassportFixture(PASSPORT_FIXTURES.thin)).world,
    x: Float32Array.from(nodes, ({ x }) => x),
    y: Float32Array.from(nodes, ({ y }) => y),
    priority: Uint32Array.from(
      Array.from(nodes.keys()).filter((index) => nodes[index].band !== BAND_SELF),
    ),
  },
});

const MAX_CLUSTER_GAP = 0.25;

const LARGE = toScene(makePassportFixture(PASSPORT_FIXTURES.large));

describe("buildClusters", () => {
  it("points each node at the nearest more salient node of its band", () => {
    const { parent, gap } = buildClusters(
      sceneOf([
        { band: BAND_SELF, x: 0, y: 0 },
        { band: BAND_MINE, x: 0.3, y: 0 },
        { band: BAND_MINE, x: 0.36, y: 0 },
        { band: BAND_MINE, x: 0.31, y: 0.02 },
        { band: BAND_CIRCLES, x: 0.305, y: 0 },
      ]),
    );

    expect(Array.from(parent)).toEqual([-1, -1, 1, 1, -1]);
    expect(gap[2]).toBeCloseTo(0.06, 6);
    expect(gap[3]).toBeCloseTo(Math.hypot(0.01, 0.02), 6);
    expect(gap[1]).toBe(Number.POSITIVE_INFINITY);
  });

  it("leaves a node on its own when nothing more salient is within reach", () => {
    const { parent } = buildClusters(
      sceneOf([
        { band: BAND_SELF, x: 0, y: 0 },
        { band: BAND_MINE, x: -0.5, y: 0 },
        { band: BAND_MINE, x: -0.5 + MAX_CLUSTER_GAP + 0.01, y: 0 },
      ]),
    );

    expect(Array.from(parent)).toEqual([-1, -1, -1]);
  });

  it("matches a brute force search on a large passport", () => {
    const { parent, gap } = buildClusters(LARGE);
    const { x, y, priority } = LARGE.world;
    const sample = priority.filter((_, position) => position % 97 === 0);

    for (const node of sample) {
      const position = priority.indexOf(node);
      const above = priority
        .subarray(0, position)
        .filter((other) => LARGE.band[other] === LARGE.band[node]);
      const nearest = above.reduce(
        (best, other) => {
          const distance = Math.hypot(x[other] - x[node], y[other] - y[node]);

          return distance < best.distance ? { index: other, distance } : best;
        },
        { index: -1, distance: MAX_CLUSTER_GAP },
      );

      expect(parent[node]).toBe(nearest.index);

      if (nearest.index >= 0) expect(gap[node]).toBeCloseTo(nearest.distance, 5);
    }
  });
});
