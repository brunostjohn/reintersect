import { describe, expect, it } from "vitest";
import { BAND_CIRCLES, BAND_MINE, BAND_UNEXPLORED } from "#model/constants.ts";
import { cellSize, FIELD_GRID, TERRAIN_EXTENT } from "./field";
import { bandPeaks } from "./peaks";
import { terrainScene } from "./terrainFixtures";

type Spike = readonly [column: number, row: number, value: number];

const SIDE = FIELD_GRID + 1;

const CELL = cellSize(FIELD_GRID);

const worldOf = (index: number) => index * CELL - TERRAIN_EXTENT;

const spikes = (...entries: readonly Spike[]) =>
  entries.reduce(
    (field, [column, row, value]) => {
      field[row * SIDE + column] = value;

      return field;
    },
    new Float32Array(SIDE * SIDE),
  );

interface NodeAtOptions {
  readonly column: number;
  readonly row: number;
  readonly band: number;
  readonly salience?: number;
}

const nodeAt = ({ column, row, band, salience = 0.5 }: NodeAtOptions) => ({
  x: worldOf(column),
  y: worldOf(row),
  band,
  salience,
});

const namers = (band: number, ...entries: readonly Spike[]) =>
  terrainScene(entries.map(([column, row]) => nodeAt({ column, row, band })));

const cellsOf = (peaks: ReturnType<typeof bandPeaks>) =>
  peaks.map((peak) => [
    Math.round((peak.x + TERRAIN_EXTENT) / CELL),
    Math.round((peak.y + TERRAIN_EXTENT) / CELL),
  ]);

describe("bandPeaks", () => {
  it("keeps only the highest point within the 4-cell window", () => {
    const entries: readonly Spike[] = [
      [60, 60, 0.9],
      [64, 60, 0.7],
      [64, 64, 0.8],
    ];
    const peaks = bandPeaks({
      scene: namers(BAND_CIRCLES, ...entries),
      field: spikes(...entries),
      band: 2,
    });

    expect(cellsOf(peaks)).toEqual([[60, 60]]);
  });

  it("keeps both maxima once they sit 5 cells apart, highest first", () => {
    const entries: readonly Spike[] = [
      [65, 60, 0.7],
      [60, 60, 0.9],
    ];
    const peaks = bandPeaks({
      scene: namers(BAND_CIRCLES, ...entries),
      field: spikes(...entries),
      band: 2,
    });

    expect(cellsOf(peaks)).toEqual([
      [60, 60],
      [65, 60],
    ]);
    expect(peaks.map((peak) => peak.value)).toEqual([0.9, 0.7].map(Math.fround));
  });

  it("ignores the outer 4 cells of the grid", () => {
    const entries: readonly Spike[] = [
      [3, 80, 1],
      [4, 120, 1],
      [80, FIELD_GRID - 3, 1],
    ];
    const peaks = bandPeaks({
      scene: namers(BAND_CIRCLES, ...entries),
      field: spikes(...entries),
      band: 2,
    });

    expect(cellsOf(peaks)).toEqual([[4, 120]]);
  });

  it("needs .18 for your peaks and .3 for everyone else's", () => {
    const entries: readonly Spike[] = [
      [40, 40, 0.17],
      [60, 40, 0.18],
      [80, 40, 0.29],
      [100, 40, 0.3],
    ];
    const field = spikes(...entries);
    const yours = bandPeaks({ scene: namers(BAND_MINE, ...entries), field, band: 1 });
    const theirs = bandPeaks({ scene: namers(BAND_CIRCLES, ...entries), field, band: 2 });

    expect(cellsOf(yours)).toEqual([
      [100, 40],
      [80, 40],
      [60, 40],
    ]);
    expect(cellsOf(theirs)).toEqual([[100, 40]]);
  });

  it("names a peak after the most salient node of its band within .09", () => {
    const scene = terrainScene([
      nodeAt({ column: 90, row: 90, band: BAND_MINE, salience: 0.2 }),
      nodeAt({ column: 94, row: 90, band: BAND_MINE, salience: 0.6 }),
      nodeAt({ column: 90, row: 98, band: BAND_MINE, salience: 0.9 }),
      nodeAt({ column: 91, row: 91, band: BAND_CIRCLES, salience: 1 }),
    ]);
    const peaks = bandPeaks({ scene, field: spikes([90, 90, 1]), band: 1 });

    expect(peaks.map((peak) => peak.node)).toEqual([2]);
  });

  it("falls back to the outer band when none of your circles sit near a peak", () => {
    const scene = terrainScene([
      nodeAt({ column: 40, row: 40, band: BAND_UNEXPLORED, salience: 0.3 }),
      nodeAt({ column: 120, row: 120, band: BAND_UNEXPLORED, salience: 0.9 }),
      nodeAt({ column: 121, row: 120, band: BAND_CIRCLES, salience: 0.1 }),
    ]);
    const peaks = bandPeaks({ scene, field: spikes([40, 40, 0.9], [120, 120, 0.8]), band: 2 });

    expect(peaks.map((peak) => peak.node)).toEqual([1, 3]);
  });

  it("drops peaks nobody can name and ranks the rest by height", () => {
    const entries: readonly Spike[] = [
      [40, 40, 0.9],
      [100, 100, 0.6],
    ];
    const scene = terrainScene([
      ...entries.map(([column, row]) => nodeAt({ column, row, band: BAND_MINE })),
      nodeAt({ column: 70, row: 140, band: BAND_CIRCLES }),
    ]);
    const field = spikes(...entries, [70, 140, 0.8]);
    const yours = bandPeaks({ scene, field, band: 1 });
    const theirs = bandPeaks({ scene, field, band: 2 });

    expect(yours.map(({ band, rank, appearsAtMs }) => [band, rank, appearsAtMs])).toEqual([
      [1, 0, 4120],
      [1, 1, 4180],
    ]);
    expect(theirs.map(({ band, rank, appearsAtMs }) => [band, rank, appearsAtMs])).toEqual([
      [2, 0, 900],
    ]);
  });
});
