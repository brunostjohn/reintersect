import type { PassportScene } from "#types.ts";
import { Array } from "effect";
import { GROW_MS, GROWTH_FROM_MS, GROWTH_SPAN_MS, GROWTH_STEPS } from "#model/intro.ts";
import { contourLevels, MINE_CONTOUR_LEVELS } from "./contour";
import { fieldPeak, mineWeight, normalizeField, splatField } from "./field";

const SNAPSHOT_GRID = 110;

const LAST_STEP = GROWTH_STEPS - 1;

const cutoffMs = (step: number) =>
  GROWTH_FROM_MS + (GROWTH_SPAN_MS * (step + 1)) / GROWTH_STEPS + 1;

export const growthSnapshots = (scene: PassportScene) => {
  const { world } = scene;
  const weight = mineWeight(scene);
  const splat = (members: Uint32Array) =>
    splatField({ grid: SNAPSHOT_GRID, world, members, weight });
  const full = splat(world.mine);
  const peak = fieldPeak(full);

  return Array.makeBy(GROWTH_STEPS, (step) => {
    const field =
      step === LAST_STEP
        ? full
        : splat(world.mine.filter((node) => world.landAtMs[node] + GROW_MS <= cutoffMs(step)));

    return contourLevels({
      field: normalizeField(field, peak),
      grid: SNAPSHOT_GRID,
      levels: MINE_CONTOUR_LEVELS,
    });
  });
};
