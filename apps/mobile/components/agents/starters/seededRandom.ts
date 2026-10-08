/** biome-ignore-all lint/suspicious/noBitwiseOperators: FNV-1a and mulberry32 are defined in terms of them */

interface StarterSeedOptions {
  readonly memberId: string;
  readonly dateKey: string;
  readonly shuffleCount: number;
}

const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;
const MULBERRY_INCREMENT = 0x6d_2b_79_f5;
const UINT32_RANGE = 4_294_967_296;

export const fnv1a32 = (input: string) =>
  Array.from({ length: input.length }, (_, index) => input.charCodeAt(index)).reduce(
    (hash, code) => Math.imul(hash ^ code, FNV_PRIME) >>> 0,
    FNV_OFFSET,
  );

export const mulberry32 = (seed: number) => {
  const state = { value: seed >>> 0 };

  return () => {
    state.value = (state.value + MULBERRY_INCREMENT) | 0;
    const mixed = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value);
    const spread = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((spread ^ (spread >>> 14)) >>> 0) / UINT32_RANGE;
  };
};

export const seededShuffle = <A>(items: ReadonlyArray<A>, rng: () => number) => {
  const shuffled = [...items];

  shuffled.forEach((_, offset) => {
    const index = shuffled.length - 1 - offset;
    if (index === 0) return;

    const swapWith = Math.floor(rng() * (index + 1));
    const held = shuffled[index];
    shuffled[index] = shuffled[swapWith];
    shuffled[swapWith] = held;
  });

  return shuffled;
};

export const makeStarterSeed = ({ memberId, dateKey, shuffleCount }: StarterSeedOptions) =>
  `${memberId}::${dateKey}::${shuffleCount}`;
