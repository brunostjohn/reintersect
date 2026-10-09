import type { PassportScene } from "#types.ts";
import type { TerrainBand, TerrainPeak } from "./types";
import { Array, Option, Order, pipe } from "effect";
import { BAND_CIRCLES, BAND_MINE, BAND_UNEXPLORED } from "#model/constants.ts";
import { GROWTH_FROM_MS, GROWTH_SPAN_MS } from "#model/intro.ts";
import { cellSize, FIELD_GRID, TERRAIN_EXTENT } from "./field";

const PEAK_WINDOW = 4;

const PEAK_NAME_RADIUS = 0.09;

const PEAK_STAGGER_MS = 60;

const REST_PEAKS_FROM_MS = 900;

interface PeakRule {
  readonly min: number;
  readonly names: readonly number[];
  readonly fromMs: number;
}

const PEAK_RULES: Readonly<Record<TerrainBand, PeakRule>> = {
  1: { min: 0.18, names: [BAND_MINE], fromMs: GROWTH_FROM_MS + GROWTH_SPAN_MS },
  2: { min: 0.3, names: [BAND_CIRCLES, BAND_UNEXPLORED], fromMs: REST_PEAKS_FROM_MS },
};

const SIDE = FIELD_GRID + 1;

const CELL = cellSize(FIELD_GRID);

const SPAN = Array.range(PEAK_WINDOW, FIELD_GRID - PEAK_WINDOW);

const WINDOW_OFFSETS = Int32Array.from(
  Array.flatMap(Array.range(-PEAK_WINDOW, PEAK_WINDOW), (dy) =>
    Array.range(-PEAK_WINDOW, PEAK_WINDOW).map((dx) => dy * SIDE + dx),
  ),
).filter((offset) => offset !== 0);

const byHeight = Order.reverse(
  Order.mapInput(Order.number, (peak: { value: number }) => peak.value),
);

interface FindPeaksOptions {
  readonly field: Float32Array;
  readonly min: number;
}

const findPeaks = ({ field, min }: FindPeaksOptions) =>
  pipe(
    SPAN,
    Array.flatMap((row) =>
      Array.filterMap(SPAN, (column) => {
        const vertex = row * SIDE + column;
        const value = field[vertex];
        const top =
          value >= min && WINDOW_OFFSETS.every((offset) => field[vertex + offset] <= value);

        return top
          ? Option.some({
              x: column * CELL - TERRAIN_EXTENT,
              y: row * CELL - TERRAIN_EXTENT,
              value,
            })
          : Option.none();
      }),
    ),
    Array.sort(byHeight),
  );

interface NamePeakOptions {
  readonly scene: PassportScene;
  readonly peak: Pick<TerrainPeak, "x" | "y">;
  readonly members: Uint32Array;
}

const namePeak = ({ scene, peak, members }: NamePeakOptions) => {
  const { x, y } = scene.world;
  const bySalience = Order.reverse(
    Order.mapInput(Order.number, (node: number) => scene.salience[node]),
  );
  const near = members.filter(
    (node) => Math.hypot(x[node] - peak.x, y[node] - peak.y) < PEAK_NAME_RADIUS,
  );

  return pipe(near, Array.sort(bySalience), Array.head);
};

export interface BandPeaksOptions {
  readonly scene: PassportScene;
  readonly field: Float32Array;
  readonly band: TerrainBand;
}

export const bandPeaks = ({ scene, field, band }: BandPeaksOptions) => {
  const { min, names, fromMs } = PEAK_RULES[band];
  const membersOf = names.map((name) =>
    scene.world.others.filter((node) => scene.band[node] === name),
  );

  return pipe(
    findPeaks({ field, min }),
    Array.filterMap((peak) =>
      pipe(
        Array.findFirst(membersOf, (members) => namePeak({ scene, peak, members })),
        Option.map((node) => ({ ...peak, node })),
      ),
    ),
    Array.map((peak, rank) => ({
      ...peak,
      band,
      rank,
      appearsAtMs: fromMs + PEAK_STAGGER_MS * rank,
    })),
  );
};
