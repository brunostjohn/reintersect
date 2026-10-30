import type { UnitDirection } from "./knn.ts";
import { Effect } from "effect";
import { pairBaselineOf } from "./knn.ts";
import { foldPaused } from "./slices.ts";

export interface CosineBaselineOptions {
  readonly units: ReadonlyArray<UnitDirection>;
  readonly dimensions: number;
  readonly pause: Effect.Effect<void>;
}

interface SelfMoments {
  readonly units: number;
  readonly selfDots: number;
  readonly selfSquares: number;
}

const EMPTY_SELF_MOMENTS: SelfMoments = { units: 0, selfDots: 0, selfSquares: 0 };

const squaredNorm = (vector: Float64Array) =>
  vector.reduce((total, value) => total + value * value, 0);

const upperTriangleNorm = (matrix: Float64Array, dimensions: number) =>
  matrix.reduce(
    (total, value, index) =>
      total + value * value * (index % dimensions === Math.floor(index / dimensions) ? 1 : 2),
    0,
  );

const accumulate =
  (sum: Float64Array, second: Float64Array) =>
  (moments: SelfMoments, { direction }: UnitDirection) => {
    const self = squaredNorm(direction);

    direction.forEach((value, row) => {
      sum[row] += value;
      direction.subarray(row).forEach((other, offset) => {
        second[row * direction.length + row + offset] += value * other;
      });
    });

    return {
      units: moments.units + 1,
      selfDots: moments.selfDots + self,
      selfSquares: moments.selfSquares + self * self,
    } satisfies SelfMoments;
  };

export const cosineBaseline = Effect.fn("stories.themes.cosineBaseline")(function* ({
  units,
  dimensions,
  pause,
}: CosineBaselineOptions) {
  const sum = new Float64Array(dimensions);
  const second = new Float64Array(dimensions * dimensions);

  const moments = yield* foldPaused(units, {
    initial: EMPTY_SELF_MOMENTS,
    step: accumulate(sum, second),
    pause,
  });

  return pairBaselineOf({
    pairs: (moments.units * (moments.units - 1)) / 2,
    sum: (squaredNorm(sum) - moments.selfDots) / 2,
    sumOfSquares: (upperTriangleNorm(second, dimensions) - moments.selfSquares) / 2,
  });
});
