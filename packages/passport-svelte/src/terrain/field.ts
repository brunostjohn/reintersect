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
  readonly into?: Float32Array;
}

interface Deposit {
  readonly bins: Float32Array;
  readonly side: number;
  readonly column: number;
  readonly row: number;
  readonly amount: number;
}

const deposit = ({ bins, side, column, row, amount }: Deposit) => {
  if (amount === 0 || column < 0 || row < 0 || column >= side || row >= side) return;

  bins[row * side + column] += amount;
};

const binMembers = ({ grid, world, members, weight }: SplatFieldOptions) => {
  const side = grid + 1;
  const cell = cellSize(grid);
  const bins = new Float32Array(side * side);

  for (const node of members) {
    const gx = (world.x[node] + TERRAIN_EXTENT) / cell;
    const gy = (world.y[node] + TERRAIN_EXTENT) / cell;
    const column = Math.floor(gx);
    const row = Math.floor(gy);
    const fx = gx - column;
    const fy = gy - row;
    const amount = weight(node);

    deposit({ bins, side, column, row, amount: amount * (1 - fx) * (1 - fy) });
    deposit({ bins, side, column: column + 1, row, amount: amount * fx * (1 - fy) });
    deposit({ bins, side, column, row: row + 1, amount: amount * (1 - fx) * fy });
    deposit({ bins, side, column: column + 1, row: row + 1, amount: amount * fx * fy });
  }

  return bins;
};

interface BlurPass {
  readonly from: Float32Array;
  readonly to: Float32Array;
  readonly side: number;
  readonly kernel: Float64Array;
  readonly stride: number;
}

const blur = ({ from, to, side, kernel, stride }: BlurPass) => {
  const reach = (kernel.length - 1) / 2;

  for (const [at, value] of from.entries()) {
    if (value === 0) continue;

    const position = stride === 1 ? at % side : Math.floor(at / side);
    const first = Math.max(0, position - reach);
    const taps = kernel.subarray(
      first - position + reach,
      Math.min(side - 1, position + reach) - position + reach + 1,
    );

    for (const [k, share] of taps.entries())
      to[at + (first + k - position) * stride] += value * share;
  }

  return to;
};

export const splatField = (options: SplatFieldOptions) => {
  const { grid, into } = options;
  const side = grid + 1;
  const cell = cellSize(grid);
  const reach = Math.ceil((REACH_SIGMAS * SIGMA) / cell);
  const kernel = Float64Array.from({ length: 2 * reach + 1 }, (_, k) =>
    gaussian((k - reach) * cell),
  );
  const rows = blur({
    from: binMembers(options),
    to: new Float32Array(side * side),
    side,
    kernel,
    stride: 1,
  });

  return blur({
    from: rows,
    to: into ?? new Float32Array(side * side),
    side,
    kernel,
    stride: side,
  });
};

export const fieldPeak = (field: Float32Array) =>
  field.reduce((peak, value) => Math.max(peak, value), 0);

export const normalizeField = (field: Float32Array, peak = fieldPeak(field)) => {
  const scale = peak || 1;

  return field.map((value) => value / scale);
};
