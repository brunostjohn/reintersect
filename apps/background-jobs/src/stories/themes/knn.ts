import type { StoryCosineBaseline, StoryNeighbor, StoryUnitVector } from "./types.ts";
import { Array, HashMap, Option, Order, pipe } from "effect";

export interface NearestNeighborsOptions {
  readonly vectors: ReadonlyArray<StoryUnitVector>;
  readonly dimensions: number;
  readonly k: number;
  readonly minCosine: number;
}

interface UnitDirection {
  readonly unitKey: string;
  readonly direction: Float64Array;
}

type NeighborRankings = HashMap.HashMap<string, ReadonlyArray<StoryNeighbor>>;

interface PairScan {
  readonly rankings: NeighborRankings;
  readonly pairs: number;
  readonly sum: number;
  readonly sumOfSquares: number;
}

const MIN_BASELINE_SD = 1e-6;

const byUnitKey = Order.mapInput(Order.string, (unit: UnitDirection) => unit.unitKey);

const byCosineThenKey = Order.combine(
  Order.mapInput(Order.reverse(Order.number), (neighbor: StoryNeighbor) => neighbor.cosine),
  Order.mapInput(Order.string, (neighbor: StoryNeighbor) => neighbor.unitKey),
);

const directionOf = ({ unitKey, vector }: StoryUnitVector) =>
  Option.map(
    Option.liftPredicate(Math.hypot(...vector), (norm) => norm > 0),
    (norm) => ({
      unitKey,
      direction: Float64Array.from(vector, (value) => value / norm),
    }),
  );

const cosineOf = (left: UnitDirection, right: UnitDirection) =>
  Math.min(
    1,
    left.direction.reduce((sum, value, index) => sum + value * right.direction[index], 0),
  );

export const cosine = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) => {
  const norms = Math.hypot(...left) * Math.hypot(...right);

  if (left.length !== right.length || norms === 0) return Option.none<number>();

  const dot = Array.reduce(
    Array.zipWith(left, right, (a, b) => a * b),
    0,
    (sum, product) => sum + product,
  );

  return Option.some(dot / norms);
};

interface OfferOptions {
  readonly k: number;
  readonly owner: string;
  readonly neighbor: StoryNeighbor;
}

const offer =
  ({ k, owner, neighbor }: OfferOptions) =>
  (rankings: NeighborRankings) => {
    const kept = Option.getOrElse(HashMap.get(rankings, owner), () => Array.empty<StoryNeighbor>());

    const outranksLast = Option.match(Array.get(kept, k - 1), {
      onNone: () => true,
      onSome: (last) => byCosineThenKey(neighbor, last) < 0,
    });

    if (!outranksLast) return rankings;

    return HashMap.set(
      rankings,
      owner,
      pipe(kept, Array.append(neighbor), Array.sort(byCosineThenKey), Array.take(k)),
    );
  };

const baselineOf = ({ pairs, sum, sumOfSquares }: PairScan) => {
  const mean = sum / pairs;
  const sd = Math.sqrt(Math.max(0, sumOfSquares / pairs - mean * mean));

  return Option.liftPredicate(
    { mean, sd } satisfies StoryCosineBaseline,
    () => sd > MIN_BASELINE_SD,
  );
};

export const nearestNeighbors = ({
  vectors,
  dimensions,
  k,
  minCosine,
}: NearestNeighborsOptions) => {
  const empty: PairScan = { rankings: HashMap.empty(), pairs: 0, sum: 0, sumOfSquares: 0 };

  const units = pipe(
    vectors,
    Array.filter(({ vector }) => vector.length === dimensions),
    Array.filterMap(directionOf),
    Array.sort(byUnitKey),
    Array.dedupeAdjacentWith((left, right) => left.unitKey === right.unitKey),
  );

  const scan = Array.reduce(units, empty, (scanned, left, position) =>
    Array.reduce(Array.drop(units, position + 1), scanned, (current, right) => {
      const similarity = cosineOf(left, right);
      const counted = {
        ...current,
        pairs: current.pairs + 1,
        sum: current.sum + similarity,
        sumOfSquares: current.sumOfSquares + similarity * similarity,
      };

      if (k < 1 || similarity < minCosine) return counted;

      return {
        ...counted,
        rankings: pipe(
          counted.rankings,
          offer({
            k,
            owner: left.unitKey,
            neighbor: { unitKey: right.unitKey, cosine: similarity },
          }),
          offer({
            k,
            owner: right.unitKey,
            neighbor: { unitKey: left.unitKey, cosine: similarity },
          }),
        ),
      };
    }),
  );

  return {
    neighbors: scan.rankings,
    baseline: Option.flatMap(
      Option.liftPredicate(scan, ({ pairs }) => pairs > 1),
      baselineOf,
    ),
  };
};
