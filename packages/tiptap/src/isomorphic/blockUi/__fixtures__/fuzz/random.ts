/** biome-ignore-all lint/suspicious/noBitwiseOperators: mulberry32 and the seed scramble are defined in terms of them */

import { Array } from "effect";

const GOLDEN_GAMMA = 0x9e_37_79_b9;

const MODE_SALT = { realistic: 0x5b_d1_e9_95, chaos: 0x27_d4_eb_2f } as const;

const scramble = (value: number) => {
  const a = Math.imul(value ^ (value >>> 16), 0x7f_eb_35_2d);
  const b = Math.imul(a ^ (a >>> 15), 0x84_6c_a6_8b);

  return (b ^ (b >>> 16)) >>> 0;
};

export const fuzzSeedState = (seed: number, mode: keyof typeof MODE_SALT) =>
  scramble((Math.imul(seed | 0, GOLDEN_GAMMA) ^ MODE_SALT[mode]) >>> 0);

export class FuzzRandom {
  #state: number;

  constructor(state: number) {
    this.#state = state >>> 0;
  }

  next() {
    this.#state = (this.#state + 0x6d_2b_79_f5) >>> 0;

    const a = Math.imul(this.#state ^ (this.#state >>> 15), 1 | this.#state);
    const b = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;

    return ((b ^ (b >>> 14)) >>> 0) / 4_294_967_296;
  }

  int(min: number, max: number) {
    return max <= min ? min : min + Math.floor(this.next() * (max - min + 1));
  }

  chance(probability: number) {
    return this.next() < probability;
  }

  pick<A>(items: ReadonlyArray<A>) {
    return items[Math.floor(this.next() * items.length)];
  }

  weighted<A>(entries: ReadonlyArray<readonly [A, number]>) {
    const bounds = Array.scan(entries, 0, (sum, [, weight]) => sum + weight).slice(1);
    const target = this.next() * (bounds.at(-1) ?? 0);
    const index = bounds.findIndex((bound) => bound > target);

    return entries[index === -1 ? entries.length - 1 : index][0];
  }

  sample<A>(items: ReadonlyArray<A>, count: number) {
    return this.shuffle(items).slice(0, count);
  }

  shuffle<A>(items: ReadonlyArray<A>) {
    return items
      .map((item) => ({ item, key: this.next() }))
      .sort((left, right) => left.key - right.key)
      .map(({ item }) => item);
  }
}
