import { describe, expect, it } from "vitest";
import { fnv1a32, makeStarterSeed, mulberry32, seededShuffle } from "./seededRandom.ts";

describe("fnv1a32", () => {
  it("matches the published FNV-1a 32-bit vectors", () => {
    expect(fnv1a32("")).toBe(0x81_1c_9d_c5);
    expect(fnv1a32("a")).toBe(0xe4_0c_29_2c);
    expect(fnv1a32("foobar")).toBe(0xbf_9c_f9_68);
  });

  it("separates nearby inputs", () => {
    expect(fnv1a32("member::2026-09-02::0")).not.toBe(fnv1a32("member::2026-09-02::1"));
  });
});

describe("mulberry32", () => {
  it("replays the same sequence for the same seed", () => {
    const first = mulberry32(42);
    const second = mulberry32(42);

    expect([first(), first(), first()]).toEqual([second(), second(), second()]);
  });

  it("stays inside the unit interval and moves between calls", () => {
    const rng = mulberry32(7);
    const draws = Array.from({ length: 50 }, () => rng());

    expect(draws.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(new Set(draws).size).toBeGreaterThan(40);
  });

  it("diverges across seeds", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});

describe("seededShuffle", () => {
  const items = ["a", "b", "c", "d", "e", "f", "g", "h"];

  it("returns a permutation without touching the input", () => {
    const shuffled = seededShuffle(items, mulberry32(3));

    expect([...shuffled].sort()).toEqual(items);
    expect(items).toEqual(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(shuffled).not.toBe(items);
  });

  it("is reproducible per seed and differs across seeds", () => {
    expect(seededShuffle(items, mulberry32(3))).toEqual(seededShuffle(items, mulberry32(3)));
    expect(seededShuffle(items, mulberry32(3))).not.toEqual(seededShuffle(items, mulberry32(4)));
  });

  it("handles empty and single-item inputs", () => {
    expect(seededShuffle([], mulberry32(1))).toEqual([]);
    expect(seededShuffle(["only"], mulberry32(1))).toEqual(["only"]);
  });
});

describe("makeStarterSeed", () => {
  it("joins member, day, and shuffle count", () => {
    expect(makeStarterSeed({ memberId: "m1", dateKey: "2026-09-02", shuffleCount: 2 })).toBe(
      "m1::2026-09-02::2",
    );
  });
});
