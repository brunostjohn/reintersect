import { Array } from "effect";

const ID_LENGTH = 24;
const MODULUS = 2_147_483_647;
const ROUND_BASES = [131, 137, 139, 149, 151] as const;

const polynomialHash = (input: string, base: number) =>
  Array.reduce(
    Array.range(0, input.length - 1),
    base,
    (hash, index) => (hash * base + input.charCodeAt(index)) % MODULUS,
  );

export const hashKey = (key: string) => polynomialHash(key, Array.headNonEmpty(ROUND_BASES));

export const combineSeed = (seed: number, key: string) => (seed + hashKey(key)) % MODULUS;

export const seedId = (prefix: string, key: string) => {
  const digest = Array.map(ROUND_BASES, (base) =>
    polynomialHash(`${prefix}:${key}`, base).toString(36).padStart(6, "0"),
  ).join("");

  return `${prefix}${digest}`.slice(0, ID_LENGTH);
};
