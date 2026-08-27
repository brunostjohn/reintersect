import { Array } from "effect";

const FNV_OFFSET = 0x81_1c_9d_c5;
const FNV_PRIME = 0x01_00_01_93;

const avalanche = (value: number) => {
  // biome-ignore lint/suspicious/noBitwiseOperators: murmur3 finalizer
  const mixed = Math.imul(value ^ (value >>> 16), 0x85_eb_ca_6b);
  // biome-ignore lint/suspicious/noBitwiseOperators: murmur3 finalizer
  const spread = Math.imul(mixed ^ (mixed >>> 13), 0xc2_b2_ae_35);

  // biome-ignore lint/suspicious/noBitwiseOperators: murmur3 finalizer
  return (spread ^ (spread >>> 16)) >>> 0;
};

const fnv1a = (input: string) => {
  let hash = FNV_OFFSET;

  for (let index = 0; index < input.length; index++) {
    // biome-ignore lint/suspicious/noBitwiseOperators: FNV-1a mixing
    hash = Math.imul(hash ^ input.charCodeAt(index), FNV_PRIME) >>> 0;
  }

  return hash;
};

const scoreLine = (key: string, messageId: string) => avalanche(fnv1a(`${key}:${messageId}`));

export interface WorkingLine {
  key: string;
  since: number;
  active: string;
  done: string;
}

type WorkingLineDraft = readonly [key: string, active: string, done: string];

export const shippedAt = (since: number, drafts: readonly WorkingLineDraft[]) =>
  Array.map(drafts, ([key, active, done]) => ({ key, since, active, done }));

export const DEFAULT_WORKING_LINE: WorkingLine = {
  key: "working",
  since: 0,
  active: "Working",
  done: "Worked",
};

interface PickWorkingLineOptions {
  lines: WorkingLine[];
  messageId: string;
  createdAt?: number;
}

export const pickWorkingLine = ({ lines, messageId, createdAt }: PickWorkingLineOptions) =>
  Array.reduce(
    lines,
    { line: DEFAULT_WORKING_LINE, score: scoreLine(DEFAULT_WORKING_LINE.key, messageId) },
    (best, line) => {
      if (createdAt !== undefined && line.since > createdAt) return best;

      const score = scoreLine(line.key, messageId);

      return score > best.score ? { line, score } : best;
    },
  ).line;
