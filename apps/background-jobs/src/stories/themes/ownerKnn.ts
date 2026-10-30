import type { PairScanOptions, UnitDirection } from "./knn.ts";
import type { StoryNeighbor } from "./types.ts";
import { Array, Iterable, Option, Order, pipe } from "effect";
import { byCosineThenKey, cosineOf } from "./knn.ts";

export interface OwnerRankingOptions extends PairScanOptions {
  readonly position: number;
}

export interface RanksAmongNearestOptions {
  readonly units: ReadonlyArray<UnitDirection>;
  readonly position: number;
  readonly candidate: StoryNeighbor;
  readonly order: ReadonlyArray<number>;
  readonly k: number;
}

export const ownerRankingOf = ({ units, position, k, minCosine }: OwnerRankingOptions) => {
  const owner = Array.unsafeGet(units, position);
  const cosines = Float64Array.from(units, (unit) => cosineOf(owner, unit));

  const byRank = Order.combine(
    Order.mapInput(Order.reverse(Order.number), (other: number) => cosines[other]),
    Order.mapInput(Order.string, (other: number) => Array.unsafeGet(units, other).unitKey),
  );
  const order = pipe(
    Array.map(units, (_, other) => other),
    Array.filter((other) => other !== position),
    Array.sort(byRank),
  );

  return {
    cosines,
    order,
    ranking: pipe(
      order,
      Array.takeWhile((other) => cosines[other] >= minCosine),
      Array.take(k),
      Array.map(
        (other): StoryNeighbor => ({
          unitKey: Array.unsafeGet(units, other).unitKey,
          cosine: cosines[other],
        }),
      ),
    ),
  };
};

export const ranksAmongNearest = ({
  units,
  position,
  candidate,
  order,
  k,
}: RanksAmongNearestOptions) => {
  const unit = Array.unsafeGet(units, position);

  const outranking = Array.fromIterable(
    Iterable.take(
      Iterable.filterMap(order, (other, scanned) =>
        Option.liftPredicate(
          scanned,
          () =>
            other !== position &&
            byCosineThenKey(
              {
                unitKey: Array.unsafeGet(units, other).unitKey,
                cosine: cosineOf(unit, Array.unsafeGet(units, other)),
              },
              candidate,
            ) < 0,
        ),
      ),
      k,
    ),
  );

  return Option.match(Array.get(outranking, k - 1), {
    onNone: () => ({ ranks: true, scanned: order.length }),
    onSome: (scanned) => ({ ranks: false, scanned: scanned + 1 }),
  });
};
