import type { PassportWeek } from "@reintersect/effect/types/passport";
import type { PassportScene } from "#types.ts";
import { DAY_MS, WEEK_MS } from "./constants";

export const mondayOf = (ms: number) => {
  const day = Math.floor(ms / DAY_MS);
  const sinceMonday = (((day + 3) % 7) + 7) % 7;

  return (day - sinceMonday) * DAY_MS;
};

export const weeksBetween = (startMs: number, endMs: number) => {
  const first = mondayOf(startMs);
  const length = Math.max(1, Math.round((mondayOf(endMs) - first) / WEEK_MS) + 1);

  return Float64Array.from({ length }, (_, index) => first + index * WEEK_MS);
};

export const sortedTimes = (times: Iterable<number>) => Float64Array.from(times).sort();

export const countAtOrBefore = (sorted: Float64Array, value: number) => {
  const search = (low: number, high: number): number => {
    if (low >= high) return low;

    const middle = Math.floor((low + high) / 2);

    return sorted[middle] <= value ? search(middle + 1, high) : search(low, middle);
  };

  return search(0, sorted.length);
};

export const weekIndexAt = (weeks: Float64Array, timeMs: number) =>
  Math.max(0, countAtOrBefore(weeks, timeMs) - 1);

export const cumulativeByWeek = (weeks: Float64Array, sorted: Float64Array) =>
  Float32Array.from(weeks, (weekStart) => countAtOrBefore(sorted, weekStart + WEEK_MS - 1));

const accumulate = (values: Float32Array) => {
  for (const index of values.keys()) {
    if (index > 0) values[index] += values[index - 1];
  }

  return values;
};

export const decisionSeries = (weeks: Float64Array, weekly: ReadonlyArray<PassportWeek>) => {
  const shaped = new Float32Array(weeks.length);
  const owned = new Float32Array(weeks.length);
  const kept = new Float32Array(weeks.length);
  const last = weeks.length - 1;

  for (const week of weekly) {
    const offset = Math.round((week.weekStart - weeks[0]) / WEEK_MS);
    const index = Math.min(last, Math.max(0, offset));

    shaped[index] += week.shaped;
    owned[index] += week.owned;
    kept[index] += week.kept;
  }

  return { shaped: accumulate(shaped), owned: accumulate(owned), kept: accumulate(kept) };
};

export const readoutAt = (scene: PassportScene, timeMs: number) => ({
  circles: countAtOrBefore(scene.readoutTimes.circles, timeMs),
  people: countAtOrBefore(scene.readoutTimes.people, timeMs),
  things: countAtOrBefore(scene.readoutTimes.things, timeMs),
});
