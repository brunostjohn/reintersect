const ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;
const RANDOM_BYTES = 10;
const MAX_TIME = 2 ** 48;

export const ULID_LENGTH = 26;
export const ULID_REGEX = /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{26}$/;

export const isUlid = (value: string): boolean => ULID_REGEX.test(value);

const assertValidTime = (timeMs: number): void => {
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs >= MAX_TIME) {
    throw new RangeError(`ULID timestamp out of range: ${timeMs}`);
  }
};

const encodeTime = (timeMs: number): string =>
  Array.from(
    { length: TIME_LENGTH },
    (_, index) => ENCODING[Math.floor(timeMs / 32 ** (TIME_LENGTH - 1 - index)) % 32],
  ).join("");

const encodeRandomness = (bytes: Uint8Array): string => {
  const value = bytes.reduce((accumulator, byte) => (accumulator << 8n) | BigInt(byte), 0n);

  return Array.from(
    { length: RANDOM_LENGTH },
    (_, index) => ENCODING[Number((value >> BigInt(5 * (RANDOM_LENGTH - 1 - index))) & 31n)],
  ).join("");
};

export const createUlid = (timeMs: number): string => {
  assertValidTime(timeMs);

  const bytes = new Uint8Array(RANDOM_BYTES);
  globalThis.crypto.getRandomValues(bytes);

  return `${encodeTime(timeMs)}${encodeRandomness(bytes)}`;
};

const fnv1a = (input: string, round: number): number => {
  const initial = (0x81_1c_9d_c5 ^ Math.imul(round + 1, 0x9e_37_79_b1)) >>> 0;

  return Array.from({ length: input.length }, (_, index) => index).reduce(
    (hash, index) => Math.imul(hash ^ input.charCodeAt(index), 0x01_00_01_93) >>> 0,
    initial,
  );
};

export const deterministicUlid = (timeMs: number, seed: string): string => {
  assertValidTime(timeMs);

  const bytes = Uint8Array.from({ length: RANDOM_BYTES }, (_, index) => fnv1a(seed, index) & 0xff);

  return `${encodeTime(timeMs)}${encodeRandomness(bytes)}`;
};

export const decodeUlidTime = (ulid: string): number => {
  if (!isUlid(ulid)) {
    throw new RangeError(`Invalid ULID: ${ulid}`);
  }

  return Array.from(ulid.slice(0, TIME_LENGTH)).reduce(
    (accumulator, char) => accumulator * 32 + ENCODING.indexOf(char),
    0,
  );
};

export const withUlidTimestamp = (ulid: string, timeMs: number): string => {
  if (!isUlid(ulid)) {
    throw new RangeError(`Invalid ULID: ${ulid}`);
  }
  assertValidTime(timeMs);

  return `${encodeTime(timeMs)}${ulid.slice(TIME_LENGTH)}`;
};

export const ulidJustBefore = (ulid: string): string =>
  withUlidTimestamp(ulid, decodeUlidTime(ulid) - 1);

export const buildSortPath = (parentSortPath: string | null, id: string): string =>
  parentSortPath === null ? id : `${parentSortPath}${id}`;

export const sortPathDepth = (sortPath: string): number => {
  if (sortPath.length === 0 || sortPath.length % ULID_LENGTH !== 0) {
    throw new RangeError(`Invalid sortPath length: ${sortPath.length}`);
  }

  return sortPath.length / ULID_LENGTH - 1;
};

export const sortPathRootId = (sortPath: string): string => sortPath.slice(0, ULID_LENGTH);

export interface ClampSortPathOptions {
  candidate: string;
  lastSortPath: string | null;
  nowMs: number;
}

export const clampSortPath = ({ candidate, lastSortPath, nowMs }: ClampSortPathOptions): string => {
  if (lastSortPath === null || candidate > lastSortPath) return candidate;

  return withUlidTimestamp(
    candidate,
    Math.max(nowMs, decodeUlidTime(sortPathRootId(lastSortPath)) + 1),
  );
};

export interface SortPathRange {
  min: string;
  max: string;
}

export const subtreeRange = (sortPath: string): SortPathRange => ({
  min: `${sortPath}${"0".repeat(ULID_LENGTH)}`,
  max: `${sortPath}${"Z".repeat(ULID_LENGTH)}`,
});
