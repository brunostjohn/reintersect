import { Array, Number, pipe, String } from "effect";

const HASH_MULTIPLIER = 31;

const HASH_MODULUS = 2_147_483_647;

const tokenHash = (token: string) =>
  Array.reduce(
    Array.fromIterable(token),
    0,
    (hash, character) => (hash * HASH_MULTIPLIER + (character.codePointAt(0) ?? 0)) % HASH_MODULUS,
  );

const tokensOf = (text: string) =>
  pipe(
    text.toLowerCase().split(/[^\p{L}\p{N}]+/u),
    Array.filter(String.isNonEmpty),
    Array.match({ onEmpty: () => [text], onNonEmpty: (tokens) => tokens }),
  );

export const fakeEmbedding = (text: string, dimensions: number) => {
  const slots = Array.map(tokensOf(text), (token) => tokenHash(token) % dimensions);
  const counts = Array.makeBy(dimensions, (slot) =>
    Array.reduce(slots, 0, (count, tokenSlot) => (tokenSlot === slot ? count + 1 : count)),
  );
  const norm = Math.sqrt(Number.sumAll(Array.map(counts, (count) => count * count)));

  return Array.map(counts, (count) => count / norm);
};
