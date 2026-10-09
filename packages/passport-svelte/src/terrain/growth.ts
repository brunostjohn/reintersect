import type { PassportScene } from "#types.ts";
import { Array, Option } from "effect";
import { GROW_MS, GROWTH_FROM_MS, GROWTH_SPAN_MS, GROWTH_STEPS } from "#model/intro.ts";
import { contourLevels, MINE_CONTOUR_LEVELS } from "./contour";
import { fieldPeak, mineWeight, normalizeField, splatField } from "./field";

const SNAPSHOT_GRID = 110;

const LAST_STEP = GROWTH_STEPS - 1;

const cutoffMs = (step: number) =>
  GROWTH_FROM_MS + (GROWTH_SPAN_MS * (step + 1)) / GROWTH_STEPS + 1;

const CUTOFFS_MS = Array.makeBy(LAST_STEP, cutoffMs);

const stepOf = (landedAtMs: number) =>
  Array.findFirstIndex(CUTOFFS_MS, (cutoff) => landedAtMs <= cutoff).pipe(
    Option.getOrElse(() => LAST_STEP),
  );

export const growthSnapshots = (scene: PassportScene) => {
  const { world } = scene;
  const weight = mineWeight(scene);
  const steps = Array.groupBy(world.mine, (node) => String(stepOf(world.landAtMs[node] + GROW_MS)));
  const field = new Float32Array((SNAPSHOT_GRID + 1) ** 2);
  const full = splatField({ grid: SNAPSHOT_GRID, world, members: world.mine, weight });
  const peak = fieldPeak(full);
  const growing = Array.makeBy(LAST_STEP, (step) =>
    splatField({
      grid: SNAPSHOT_GRID,
      world,
      members: Uint32Array.from(steps[String(step)] ?? []),
      weight,
      into: field,
    }).slice(),
  );

  return [...growing, full].map((snapshot) =>
    contourLevels({
      field: normalizeField(snapshot, peak),
      grid: SNAPSHOT_GRID,
      levels: MINE_CONTOUR_LEVELS,
    }),
  );
};
