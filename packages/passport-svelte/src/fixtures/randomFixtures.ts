import type { FixtureRandom } from "./types";
import { fnv1a32, mulberry32 } from "./seededRandom";

export const makeRandom = (seed: number): FixtureRandom => {
  const next = mulberry32(seed);

  return {
    next,
    int: (max) => Math.floor(next() * max),
    chance: (probability) => next() < probability,
    pick: (items) => items[Math.floor(next() * items.length)],
    pickWeighted: (entries) => {
      const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
      const target = next() * total;
      const cumulative = entries.map((_, index) =>
        entries.slice(0, index + 1).reduce((sum, [, weight]) => sum + weight, 0),
      );
      const chosen = cumulative.findIndex((reached) => reached > target);

      return entries[Math.max(0, chosen)][0];
    },
  };
};

export const fixtureId = (seed: number, index: number) =>
  ["a", "b", "c"]
    .map((lane) => fnv1a32(`${lane}:${seed}:${index}`).toString(16).padStart(8, "0"))
    .join("")
    .slice(0, 20);

export const round4 = (value: number) => Math.round(value * 10_000) / 10_000;
