import type { PassportScene } from "#types.ts";
import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
import { BAND_MINE, BAND_SELF } from "#model/constants.ts";
import { toScene } from "#model/scene.ts";

interface TerrainPoint {
  readonly x: number;
  readonly y: number;
  readonly band: number;
  readonly salience: number;
  readonly landAtMs?: number;
}

const BASE_SCENE = toScene(makePassportFixture(PASSPORT_FIXTURES.thin));

const SELF_POINT: TerrainPoint = { x: 0, y: 0, band: BAND_SELF, salience: 1 };

export const terrainScene = (points: readonly TerrainPoint[]): PassportScene => {
  const nodes = [SELF_POINT, ...points];
  const band = Uint8Array.from(nodes, (node) => node.band);
  const others = Uint32Array.from(nodes.keys()).filter((index) => band[index] > BAND_SELF);

  return {
    ...BASE_SCENE,
    count: nodes.length,
    band,
    salience: Float32Array.from(nodes, (node) => node.salience),
    world: {
      x: Float32Array.from(nodes, (node) => node.x),
      y: Float32Array.from(nodes, (node) => node.y),
      day: new Float32Array(nodes.length),
      mine: others.filter((index) => band[index] === BAND_MINE),
      others,
      priority: others,
      landAtMs: Float32Array.from(nodes, (node) => node.landAtMs ?? 0),
      territories: [],
      maxMine: 1,
    },
  };
};
