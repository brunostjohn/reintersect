import type { PassportScene, SceneWorld } from "#types.ts";

export const TERRAIN_EXTENT = 1.12;

export const FIELD_GRID = 170;

const SIGMA = 0.075;

const SPREAD = 2 * SIGMA * SIGMA;

const REACH_SIGMAS = 3;

const MINE_WEIGHT_FLOOR = 0.4;

export const cellSize = (grid: number) => (TERRAIN_EXTENT * 2) / grid;

const gaussian = (distance: number) => Math.exp(-(distance * distance) / SPREAD);

export const mineWeight =
  ({ salience }: Pick<PassportScene, "salience">) =>
  (node: number) =>
    MINE_WEIGHT_FLOOR + Math.sqrt(salience[node]);

export interface SplatFieldOptions {
  readonly grid: number;
  readonly world: Pick<SceneWorld, "x" | "y">;
  readonly members: Uint32Array;
  readonly weight: (node: number) => number;
}

export const splatField = ({ grid, world, members, weight }: SplatFieldOptions) => {
  const side = grid + 1;
  const cell = cellSize(grid);
  const reach = Math.ceil((REACH_SIGMAS * SIGMA) / cell);
  const field = new Float32Array(side * side);
  const axis = Uint32Array.from({ length: side }, (_, index) => index);
  const falloff = new Float64Array(2 * reach + 1);

  for (const node of members) {
    const gx = (world.x[node] + TERRAIN_EXTENT) / cell;
    const gy = (world.y[node] + TERRAIN_EXTENT) / cell;
    const left = Math.max(0, Math.floor(gx) - reach);
    const top = Math.max(0, Math.floor(gy) - reach);
    const columns = axis.subarray(left, Math.min(grid, Math.floor(gx) + reach) + 1);
    const rows = axis.subarray(top, Math.min(grid, Math.floor(gy) + reach) + 1);
    const strength = weight(node);

    for (const column of columns) falloff[column - left] = gaussian((column - gx) * cell);

    for (const row of rows) {
      const rowWeight = strength * gaussian((row - gy) * cell);
      const start = row * side;

      for (const column of columns) field[start + column] += rowWeight * falloff[column - left];
    }
  }

  return field;
};

export const fieldPeak = (field: Float32Array) =>
  field.reduce((peak, value) => Math.max(peak, value), 0);

export const normalizeField = (field: Float32Array, peak = fieldPeak(field)) => {
  const scale = peak || 1;

  return field.map((value) => value / scale);
};
