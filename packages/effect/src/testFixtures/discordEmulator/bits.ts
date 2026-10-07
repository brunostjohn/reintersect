/** biome-ignore-all lint/suspicious/noBitwiseOperators: Discord flags, permissions and intents are bitfields */

import { Array } from "effect";

export const hasBits = (value: number, bits: number) => (value & bits) === bits;

export const withBits = (value: number, bits: number) => value | bits;

export const hasOnlyBits = (value: number, allowed: number) => (value & ~allowed) === 0;

export const permissionsOf = (flags: ReadonlyArray<bigint>) =>
  Array.reduce(flags, 0n, (all, flag) => all | flag);
