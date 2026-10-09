import type { PassportScene } from "#types.ts";
import type { Terrain } from "./types";
import { BAND_MINE } from "#model/constants.ts";
import { contourLevels, MINE_CONTOUR_LEVELS, REST_CONTOUR_LEVELS } from "./contour";
import { FIELD_GRID, mineWeight, normalizeField, splatField } from "./field";
import { growthSnapshots } from "./growth";
import { bandPeaks } from "./peaks";

const REST_WEIGHT = 1;

export const buildTerrain = (scene: PassportScene): Terrain => {
  const { band, world } = scene;
  const mine = normalizeField(
    splatField({
      grid: FIELD_GRID,
      world,
      members: world.others.filter((node) => band[node] === BAND_MINE),
      weight: mineWeight(scene),
    }),
  );
  const rest = normalizeField(
    splatField({
      grid: FIELD_GRID,
      world,
      members: world.others.filter((node) => band[node] > BAND_MINE),
      weight: () => REST_WEIGHT,
    }),
  );

  return {
    mine: contourLevels({ field: mine, grid: FIELD_GRID, levels: MINE_CONTOUR_LEVELS }),
    rest: contourLevels({ field: rest, grid: FIELD_GRID, levels: REST_CONTOUR_LEVELS }),
    growth: growthSnapshots(scene),
    peaks: [
      ...bandPeaks({ scene, field: mine, band: 1 }),
      ...bandPeaks({ scene, field: rest, band: 2 }),
    ],
  };
};
