import type { StoryCosineBaseline, StoryNeighbor, StoryUnitVector } from "./types.ts";
import { Array, HashMap, Option, Order, pipe } from "effect";

export interface NearestNeighborsOptions {
  readonly vectors: ReadonlyArray<StoryUnitVector>;
  readonly dimensions: number;
  readonly k: number;
  readonly minCosine: number;
}

export interface UnitDirection {
  readonly unitKey: string;
  readonly direction: Float64Array;
}

type NeighborRankings = HashMap.HashMap<string, ReadonlyArray<StoryNeighbor>>;

export interface PairMoments {
  readonly pairs: number;
  readonly sum: number;
  readonly sumOfSquares: number;
}

export interface PairScan extends PairMoments {
  readonly rankings: NeighborRankings;
}

export interface PairScanOptions {
  readonly units: ReadonlyArray<UnitDirection>;
  readonly k: number;
  readonly minCosine: number;
}

const MIN_BASELINE_SD = 1e-6;

export const EMPTY_PAIR_SCAN: PairScan = {
  rankings: HashMap.empty(),
  pairs: 0,
  sum: 0,
  sumOfSquares: 0,
};

const byUnitKey = Order.mapInput(Order.string, (unit: UnitDirection) => unit.unitKey);

export const byCosineThenKey = Order.combine(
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

export const unitDirectionsOf = (vectors: ReadonlyArray<StoryUnitVector>, dimensions: number) =>
  pipe(
    vectors,
    Array.filter(({ vector }) => vector.length === dimensions),
    Array.filterMap(directionOf),
    Array.sort(byUnitKey),
    Array.dedupeAdjacentWith((left, right) => left.unitKey === right.unitKey),
  );

export const cosineOf = (left: UnitDirection, right: UnitDirection) =>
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

const baselineOf = ({ pairs, sum, sumOfSquares }: PairMoments) => {
  const mean = sum / pairs;
  const sd = Math.sqrt(Math.max(0, sumOfSquares / pairs - mean * mean));

  return Option.liftPredicate(
    { mean, sd } satisfies StoryCosineBaseline,
    () => sd > MIN_BASELINE_SD,
  );
};

export const pairBaselineOf = (moments: PairMoments) =>
  Option.flatMap(
    Option.liftPredicate(moments, ({ pairs }) => pairs > 1),
    baselineOf,
  );

export const scanPairsFrom =
  ({ units, k, minCosine }: PairScanOptions) =>
  (scanned: PairScan, left: UnitDirection, position: number) => {
    const rights = Array.drop(units, position + 1);
    const similarities = Array.map(rights, (right) => cosineOf(left, right));
    const offers =
      k < 1
        ? Array.empty<[UnitDirection, number]>()
        : Array.filter(
            Array.zip(rights, similarities),
            ([, similarity]) => similarity >= minCosine,
          );

    return {
      pairs: scanned.pairs + rights.length,
      sum: Array.reduce(similarities, scanned.sum, (sum, similarity) => sum + similarity),
      sumOfSquares: Array.reduce(
        similarities,
        scanned.sumOfSquares,
        (sum, similarity) => sum + similarity * similarity,
      ),
      rankings: Array.reduce(offers, scanned.rankings, (rankings, [right, similarity]) =>
        pipe(
          rankings,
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
      ),
    } satisfies PairScan;
  };

export const nearestOf = (scan: PairScan) => ({
  neighbors: scan.rankings,
  baseline: pairBaselineOf(scan),
});

export const nearestNeighbors = ({
  vectors,
  dimensions,
  k,
  minCosine,
}: NearestNeighborsOptions) => {
  const units = unitDirectionsOf(vectors, dimensions);

  return nearestOf(Array.reduce(units, EMPTY_PAIR_SCAN, scanPairsFrom({ units, k, minCosine })));
};
