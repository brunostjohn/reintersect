import type { Prng } from "#evals/slack/workspace/types";
import { Array, Option, Order, pipe, Utils } from "effect";

const byKey = Order.mapInput(Order.number, ([key]: readonly [number, unknown]) => key);

export const createPrng = (seed: number, stream = 0): Prng => {
  const generator = new Utils.PCGRandom(stream, seed);
  const float = () => generator.number();
  const int = (min: number, max: number) => min + generator.integer(Math.max(0, max - min) + 1);

  const shuffleNonEmpty = <A>(items: Array.NonEmptyReadonlyArray<A>) =>
    Array.map(
      Array.sort(
        Array.map(items, (item) => [float(), item] as const),
        byKey,
      ),
      ([, item]) => item,
    );

  const shuffle = <A>(items: ReadonlyArray<A>): ReadonlyArray<A> =>
    Array.match(items, { onEmpty: () => [], onNonEmpty: shuffleNonEmpty });

  return {
    float,
    int,
    chance: (probability) => float() < probability,
    pick: (items) => Array.unsafeGet(items, generator.integer(items.length)),
    shuffle,
    shuffleNonEmpty,
    sample: (items, count) => Array.take(shuffle(items), count),
    subset: (items, share) => Array.filter(items, () => float() < share),
    weighted: (items, weight) => {
      const target = float() * Array.reduce(items, 0, (sum, item) => sum + weight(item));
      const [, cumulative] = Array.mapAccum(items, 0, (sum, item) => {
        const upTo = sum + weight(item);

        return [upTo, [upTo, item] as const];
      });

      return pipe(
        Array.findFirst(cumulative, ([upTo]) => upTo > target),
        Option.map(([, item]) => item),
        Option.getOrElse(() => Array.lastNonEmpty(items)),
      );
    },
  };
};
