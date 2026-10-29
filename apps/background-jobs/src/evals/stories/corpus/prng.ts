import type { Prng } from "#evals/stories/corpus/types";
import { Array, Order, Utils } from "effect";

const byKey = Order.mapInput(Order.number, ([key]: readonly [number, unknown]) => key);

export const createPrng = (seed: number, stream = 0): Prng => {
  const generator = new Utils.PCGRandom(stream, seed);
  const float = () => generator.number();

  const shuffle = <A>(items: ReadonlyArray<A>) =>
    Array.map(
      Array.sort(
        Array.map(items, (item) => [float(), item] as const),
        byKey,
      ),
      ([, item]) => item,
    );

  return {
    float,
    int: (min, max) => min + generator.integer(Math.max(0, max - min) + 1),
    chance: (probability) => float() < probability,
    pick: (items) => Array.unsafeGet(items, generator.integer(items.length)),
    shuffle,
    sample: (items, count) => Array.take(shuffle(items), count),
  };
};
