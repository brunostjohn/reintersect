// biome-ignore-all lint/suspicious/noBitwiseOperators: FNV-1a and mulberry32 are defined over 32-bit integer arithmetic
import { Array } from "effect";
import { FNV1A32_OFFSET_BASIS, FNV1A32_PRIME } from "./constants";

const UTF8 = new TextEncoder();

const UINT32_RANGE = 2 ** 32;

const MULBERRY32_INCREMENT = 0x6d_2b_79_f5;

export const fnv1a32 = (text: string) =>
  Array.reduce(
    UTF8.encode(text),
    FNV1A32_OFFSET_BASIS,
    (hash, byte) => Math.imul(hash ^ byte, FNV1A32_PRIME) >>> 0,
  );

export const unitHash = (text: string) => fnv1a32(text) / UINT32_RANGE;

export const mulberry32 = (seed: number) => {
  const state = Uint32Array.of(seed);

  return () => {
    state[0] += MULBERRY32_INCREMENT;

    const [value] = state;
    const mixed = Math.imul(value ^ (value >>> 15), value | 1);
    const spread = mixed ^ (mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61));

    return ((spread ^ (spread >>> 14)) >>> 0) / UINT32_RANGE;
  };
};

export const nodeRandom = (seed: number, nodeId: string) =>
  mulberry32((seed ^ fnv1a32(nodeId)) >>> 0);

export const passportSeed = (memberId: string) => fnv1a32(`passport\u001f${memberId}`);
