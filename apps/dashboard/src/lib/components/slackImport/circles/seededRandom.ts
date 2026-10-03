import { Array, pipe } from "effect";

const MODULUS = 2_147_483_647;

const MULTIPLIER = 48_271;

export class SeededRandom {
  #state: number;

  constructor(seed: number) {
    this.#state = (Math.abs(Math.trunc(seed)) % (MODULUS - 1)) + 1;
  }

  next = () => {
    this.#state = (this.#state * MULTIPLIER) % MODULUS;
    return this.#state / MODULUS;
  };

  int = (max: number) => Math.floor(this.next() * max);

  between = (min: number, max: number) => min + this.int(max - min + 1);

  chance = (probability: number) => this.next() < probability;

  pick = <T>(items: Array.NonEmptyReadonlyArray<T>) =>
    items[this.int(items.length)] ?? Array.headNonEmpty(items);

  sample = (items: readonly string[], count: number) =>
    pipe(
      Array.makeBy(Math.max(1, count * 2), () => items[this.int(items.length)] ?? ""),
      (picked) => Array.fromIterable(new Set(picked)),
      Array.filter((item) => item.length > 0),
      Array.take(count),
    );
}
