import { describe, expect, it } from "vitest";
import {
  buildSortPath,
  clampSortPath,
  createUlid,
  decodeUlidTime,
  deterministicUlid,
  isUlid,
  sortPathDepth,
  sortPathRootId,
  subtreeRange,
  ULID_LENGTH,
  ULID_REGEX,
  ulidJustBefore,
  withUlidTimestamp,
} from "./ulid.ts";

const SAMPLE_TIMES = [0, 1, 1_469_918_176_385, Date.UTC(2026, 6, 31), 2 ** 48 - 1];

describe("createUlid", () => {
  it("produces 26-char uppercase Crockford ulids", () => {
    for (const timeMs of SAMPLE_TIMES) {
      const ulid = createUlid(timeMs);
      expect(ulid).toHaveLength(ULID_LENGTH);
      expect(ulid).toMatch(ULID_REGEX);
    }
  });

  it("round-trips the timestamp", () => {
    for (const timeMs of SAMPLE_TIMES) {
      expect(decodeUlidTime(createUlid(timeMs))).toBe(timeMs);
    }
  });

  it("rejects out-of-range timestamps", () => {
    expect(() => createUlid(-1)).toThrow(RangeError);
    expect(() => createUlid(2 ** 48)).toThrow(RangeError);
    expect(() => createUlid(1.5)).toThrow(RangeError);
  });

  it("mints distinct ids for the same timestamp", () => {
    const ids = new Set(Array.from({ length: 100 }, () => createUlid(1_469_918_176_385)));
    expect(ids.size).toBe(100);
  });
});

describe("deterministicUlid", () => {
  it("is stable for identical inputs", () => {
    const a = deterministicUlid(1_469_918_176_385, "cmdofvr28000rslkayemretc8");
    const b = deterministicUlid(1_469_918_176_385, "cmdofvr28000rslkayemretc8");
    expect(a).toBe(b);
    expect(a).toMatch(ULID_REGEX);
    expect(decodeUlidTime(a)).toBe(1_469_918_176_385);
  });

  it("differs across seeds and timestamps", () => {
    const base = deterministicUlid(1_469_918_176_385, "seed-a");
    expect(deterministicUlid(1_469_918_176_385, "seed-b")).not.toBe(base);
    expect(deterministicUlid(1_469_918_176_386, "seed-a")).not.toBe(base);
    expect(deterministicUlid(1_469_918_176_386, "seed-a").slice(10)).toBe(base.slice(10));
  });
});

describe("withUlidTimestamp", () => {
  it("rewrites the time portion and keeps the randomness", () => {
    const original = createUlid(1000);
    const rewritten = withUlidTimestamp(original, 2000);

    expect(decodeUlidTime(rewritten)).toBe(2000);
    expect(rewritten.slice(10)).toBe(original.slice(10));
    expect(rewritten).toMatch(ULID_REGEX);
  });

  it("rejects malformed ulids", () => {
    expect(() => withUlidTimestamp("not-a-ulid", 2000)).toThrow(RangeError);
    expect(() => decodeUlidTime("iiiiiiiiiiiiiiiiiiiiiiiiii")).toThrow(RangeError);
  });
});

describe("ulidJustBefore", () => {
  it("moves the time back one millisecond and keeps the randomness", () => {
    const original = createUlid(Date.UTC(2026, 6, 31));
    const before = ulidJustBefore(original);

    expect(decodeUlidTime(before)).toBe(Date.UTC(2026, 6, 31) - 1);
    expect(before.slice(10)).toBe(original.slice(10));
    expect(before < original).toBe(true);
  });
});

describe("isUlid", () => {
  it("rejects lowercase and excluded Crockford letters", () => {
    const valid = createUlid(1_469_918_176_385);
    expect(isUlid(valid)).toBe(true);
    expect(isUlid(valid.toLowerCase())).toBe(false);
    expect(isUlid(`I${valid.slice(1)}`)).toBe(false);
    expect(isUlid(`L${valid.slice(1)}`)).toBe(false);
    expect(isUlid(`O${valid.slice(1)}`)).toBe(false);
    expect(isUlid(`U${valid.slice(1)}`)).toBe(false);
    expect(isUlid(valid.slice(1))).toBe(false);
  });
});

describe("sortPath", () => {
  it("builds and measures paths", () => {
    const parent = createUlid(1000);
    const child = createUlid(2000);
    const childPath = buildSortPath(parent, child);

    expect(buildSortPath(null, parent)).toBe(parent);
    expect(childPath).toBe(`${parent}${child}`);
    expect(sortPathDepth(parent)).toBe(0);
    expect(sortPathDepth(childPath)).toBe(1);
    expect(sortPathRootId(childPath)).toBe(parent);
    expect(() => sortPathDepth("ABC")).toThrow(RangeError);
    expect(() => sortPathDepth("")).toThrow(RangeError);
  });

  it("keeps each thread contiguous under plain string sort", () => {
    const rootA = deterministicUlid(1000, "a");
    const rootB = deterministicUlid(2000, "b");
    const childA1 = buildSortPath(rootA, deterministicUlid(5000, "a1"));
    const childA2 = buildSortPath(rootA, deterministicUlid(6000, "a2"));
    const childB1 = buildSortPath(rootB, deterministicUlid(3000, "b1"));

    const sorted = [childB1, childA2, rootB, childA1, rootA].sort();

    expect(sorted).toEqual([rootA, childA1, childA2, rootB, childB1]);
  });

  it("subtreeRange covers exactly the descendants", () => {
    const rootA = deterministicUlid(1000, "a");
    const rootB = deterministicUlid(2000, "b");
    const childA = buildSortPath(rootA, deterministicUlid(5000, "a1"));
    const childB = buildSortPath(rootB, deterministicUlid(3000, "b1"));
    const { min, max } = subtreeRange(rootA);

    expect(childA >= min && childA <= max).toBe(true);
    expect(rootA < min).toBe(true);
    expect(rootB > max).toBe(true);
    expect(childB > max).toBe(true);
    expect(min).toMatch(/^[0-9A-Z]+$/);
    expect(max).toMatch(/^[0-9A-Z]+$/);
  });
});

describe("clampSortPath", () => {
  it("keeps the candidate when there is no predecessor or it already sorts last", () => {
    const candidate = deterministicUlid(5000, "candidate");

    expect(clampSortPath({ candidate, lastSortPath: null, nowMs: 5000 })).toBe(candidate);
    expect(
      clampSortPath({ candidate, lastSortPath: deterministicUlid(4000, "last"), nowMs: 5000 }),
    ).toBe(candidate);
  });

  it("re-stamps a behind-clock candidate past the predecessor, keeping its randomness", () => {
    const last = deterministicUlid(9000, "last");
    const candidate = deterministicUlid(5000, "candidate");
    const clamped = clampSortPath({ candidate, lastSortPath: last, nowMs: 10_000 });

    expect(clamped > last).toBe(true);
    expect(decodeUlidTime(clamped)).toBe(10_000);
    expect(clamped.slice(10)).toBe(candidate.slice(10));
  });

  it("bumps past a predecessor that is ahead of the server clock", () => {
    const last = deterministicUlid(20_000, "last");
    const candidate = deterministicUlid(5000, "candidate");
    const clamped = clampSortPath({ candidate, lastSortPath: last, nowMs: 10_000 });

    expect(clamped > last).toBe(true);
    expect(decodeUlidTime(clamped)).toBe(20_001);
  });

  it("clamps against the root of a nested predecessor path", () => {
    const root = deterministicUlid(9000, "root");
    const nested = buildSortPath(root, deterministicUlid(9500, "child"));
    const candidate = deterministicUlid(5000, "candidate");
    const clamped = clampSortPath({ candidate, lastSortPath: nested, nowMs: 8000 });

    expect(clamped > nested).toBe(true);
    expect(decodeUlidTime(clamped)).toBe(9001);
  });
});
