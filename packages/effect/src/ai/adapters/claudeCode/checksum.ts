/** biome-ignore-all lint/suspicious/noBitwiseOperators: XXH64 is defined in terms of them */

import { pipe } from "effect";
import {
  BILLING_HEADER_PREFIX,
  CCH_PLACEHOLDER,
  CCH_SEED,
} from "#ai/adapters/claudeCode/constants";
import { isJsonObject, systemBlocks } from "#ai/adapters/claudeCode/utils";

const MASK_64 = 0xffffffffffffffffn;
const PRIME_1 = 0x9e3779b185ebca87n;
const PRIME_2 = 0xc2b2ae3d27d4eb4fn;
const PRIME_3 = 0x165667b19e3779f9n;
const PRIME_4 = 0x85ebca77c2b2ae63n;
const PRIME_5 = 0x27d4eb2f165667c5n;
const STRIPE_BYTES = 32;
const LANE_BYTES = 8;
const WORD_BYTES = 4;
const CCH_MASK = 0xfffffn;
const CCH_HEX_LENGTH = 5;
const PATCHED_CCH_PATTERN = /; cch=[0-9a-f]{5};$/u;

const rotateLeft = (value: bigint, bits: bigint) =>
  (((value & MASK_64) << bits) | ((value & MASK_64) >> (64n - bits))) & MASK_64;

const round = (accumulator: bigint, lane: bigint) =>
  (rotateLeft((accumulator + lane * PRIME_2) & MASK_64, 31n) * PRIME_1) & MASK_64;

const mergeAccumulator = (hash: bigint, accumulator: bigint) =>
  ((hash ^ round(0n, accumulator)) * PRIME_1 + PRIME_4) & MASK_64;

const avalanche = (value: bigint) => {
  const shifted = ((value ^ (value >> 33n)) * PRIME_2) & MASK_64;
  const mixed = ((shifted ^ (shifted >> 29n)) * PRIME_3) & MASK_64;

  return mixed ^ (mixed >> 32n);
};

interface StripeAccumulators {
  readonly first: bigint;
  readonly second: bigint;
  readonly third: bigint;
  readonly fourth: bigint;
}

const foldStripes = (view: DataView, stripes: number, seed: bigint) =>
  Array.from({ length: stripes }, (_, index) => index * STRIPE_BYTES).reduce<StripeAccumulators>(
    (accumulators, at) => ({
      first: round(accumulators.first, view.getBigUint64(at, true)),
      second: round(accumulators.second, view.getBigUint64(at + LANE_BYTES, true)),
      third: round(accumulators.third, view.getBigUint64(at + 2 * LANE_BYTES, true)),
      fourth: round(accumulators.fourth, view.getBigUint64(at + 3 * LANE_BYTES, true)),
    }),
    {
      first: (seed + PRIME_1 + PRIME_2) & MASK_64,
      second: (seed + PRIME_2) & MASK_64,
      third: seed & MASK_64,
      fourth: (seed - PRIME_1) & MASK_64,
    },
  );

const mergeStripes = ({ first, fourth, second, third }: StripeAccumulators) =>
  pipe(
    (rotateLeft(first, 1n) +
      rotateLeft(second, 7n) +
      rotateLeft(third, 12n) +
      rotateLeft(fourth, 18n)) &
      MASK_64,
    (hash) => mergeAccumulator(hash, first),
    (hash) => mergeAccumulator(hash, second),
    (hash) => mergeAccumulator(hash, third),
    (hash) => mergeAccumulator(hash, fourth),
  );

export const xxHash64 = (bytes: Uint8Array, seed = 0n) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = bytes.byteLength;
  const stripes = Math.floor(length / STRIPE_BYTES);
  const stripeEnd = stripes * STRIPE_BYTES;
  const lanes = Math.floor((length - stripeEnd) / LANE_BYTES);
  const laneEnd = stripeEnd + lanes * LANE_BYTES;
  const wordEnd = laneEnd + (length - laneEnd >= WORD_BYTES ? WORD_BYTES : 0);

  const seeded =
    stripes > 0 ? mergeStripes(foldStripes(view, stripes, seed)) : (seed + PRIME_5) & MASK_64;

  const withLanes = Array.from(
    { length: lanes },
    (_, index) => stripeEnd + index * LANE_BYTES,
  ).reduce(
    (hash, at) =>
      (rotateLeft(hash ^ round(0n, view.getBigUint64(at, true)), 27n) * PRIME_1 + PRIME_4) &
      MASK_64,
    (seeded + BigInt(length)) & MASK_64,
  );

  const withWord =
    wordEnd > laneEnd
      ? (rotateLeft(withLanes ^ (BigInt(view.getUint32(laneEnd, true)) * PRIME_1), 23n) * PRIME_2 +
          PRIME_3) &
        MASK_64
      : withLanes;

  const withBytes = Array.from({ length: length - wordEnd }, (_, index) => wordEnd + index).reduce(
    (hash, at) =>
      (rotateLeft(hash ^ (BigInt(view.getUint8(at)) * PRIME_5), 11n) * PRIME_1) & MASK_64,
    withWord,
  );

  return avalanche(withBytes);
};

const readBillingBlock = (body: Record<string, unknown>) => {
  const [block] = systemBlocks(body);

  if (!isJsonObject(block) || typeof block.text !== "string") {
    throw new Error("Claude Code OAuth request is missing the billing system block");
  }
  if (!block.text.startsWith(BILLING_HEADER_PREFIX)) {
    throw new Error("Claude Code OAuth request has an invalid billing block");
  }

  return { block, text: block.text };
};

export const patchClaudeCodeCch = (serializedBody: string) => {
  const parsed: unknown = JSON.parse(serializedBody);

  if (!isJsonObject(parsed)) {
    throw new Error("Claude Code OAuth request body is not a JSON object");
  }

  const billing = readBillingBlock(parsed);

  if (!billing.text.includes(CCH_PLACEHOLDER)) {
    if (PATCHED_CCH_PATTERN.test(billing.text)) return serializedBody;

    throw new Error("Claude Code OAuth request has an invalid cch billing value");
  }
  if (typeof parsed.model !== "string" || !("max_tokens" in parsed)) {
    throw new Error("Claude Code OAuth request is missing model or max_tokens");
  }

  const normalized = structuredClone(parsed);
  normalized.model = "";
  delete normalized.max_tokens;

  const checksum = (
    xxHash64(new TextEncoder().encode(JSON.stringify(normalized)), CCH_SEED) & CCH_MASK
  )
    .toString(16)
    .padStart(CCH_HEX_LENGTH, "0");

  billing.block.text = billing.text.replace(CCH_PLACEHOLDER, `cch=${checksum}`);

  return JSON.stringify(parsed);
};
