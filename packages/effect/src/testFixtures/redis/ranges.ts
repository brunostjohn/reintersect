import type { RedisScoreBound } from "./types";
import { Array, Option, Order, pipe } from "effect";

export const getRedisSortedSet = (
  zsets: Map<string, Map<string, number>>,
  key: string,
): Map<string, number> =>
  Option.fromNullable(zsets.get(key)).pipe(
    Option.getOrElse(() => {
      const created = new Map<string, number>();
      zsets.set(key, created);
      return created;
    }),
  );

const parseScoreBound = (bound: string | number): RedisScoreBound => {
  if (typeof bound === "number") return { inclusive: true, value: bound };

  const inclusive = !bound.startsWith("(");
  const valueText = inclusive ? bound : bound.substring(1);
  if (valueText === "-inf") return { inclusive, value: Number.NEGATIVE_INFINITY };
  if (valueText === "+inf" || valueText === "inf") {
    return { inclusive, value: Number.POSITIVE_INFINITY };
  }
  return { inclusive, value: Number(valueText) };
};

export const redisScoreIsInRange = (score: number, min: string | number, max: string | number) => {
  const minimum = parseScoreBound(min);
  const maximum = parseScoreBound(max);
  const aboveMinimum = minimum.inclusive ? score >= minimum.value : score > minimum.value;
  const belowMaximum = maximum.inclusive ? score <= maximum.value : score < maximum.value;
  return aboveMinimum && belowMaximum;
};

export const sliceByRedisRange = (
  values: ReadonlyArray<string>,
  start: number,
  stop: number,
): Array<string> => {
  const normalize = (index: number) => (index < 0 ? values.length + index : index);
  const normalizedStart = Math.max(0, normalize(start));
  const normalizedStop = Math.min(values.length - 1, normalize(stop));
  const length = normalizedStop - normalizedStart + 1;
  if (length <= 0 || normalizedStart >= values.length) return Array.empty();
  return pipe(values, Array.drop(normalizedStart), Array.take(length));
};

const sortedSetOrder = Order.mapInput(Order.number, (entry: readonly [string, number]) => entry[1]);

export const sortedRedisMembers = (sortedSet: Map<string, number>) =>
  pipe(
    sortedSet,
    Array.fromIterable,
    Array.sort(sortedSetOrder),
    Array.map(([member]) => member),
  );
