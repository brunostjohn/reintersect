import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { fnv1a32, mulberry32, nodeRandom, passportSeed, unitHash } from "./random";

describe("passport random", () => {
  it("hashes UTF-8 bytes with 32-bit FNV-1a", () => {
    expect(fnv1a32("")).toBe(2_166_136_261);
    expect(fnv1a32("a")).toBe(3_826_002_220);
    expect(fnv1a32("foobar")).toBe(3_214_735_720);
    expect(fnv1a32("é")).toBe(fnv1a32("é"));
    expect(fnv1a32("é")).not.toBe(fnv1a32("e"));
  });

  it("maps hashes into the unit interval", () => {
    expect(unitHash("")).toBe(2_166_136_261 / 2 ** 32);
    expect(unitHash("angle\u001fnode")).toBeGreaterThanOrEqual(0);
    expect(unitHash("angle\u001fnode")).toBeLessThan(1);
  });

  it("matches the reference mulberry32 sequence", () => {
    const next = mulberry32(1);

    expect(Array.makeBy(4, () => next())).toStrictEqual([
      0.627_073_940_588_161_3, 0.002_735_721_180_215_478, 0.527_447_039_959_952_2,
      0.981_050_967_471_674_1,
    ]);
  });

  it("repeats a seeded stream and stays inside [0, 1)", () => {
    const first = mulberry32(4_294_967_295);
    const second = mulberry32(4_294_967_295);
    const draws = Array.makeBy(2000, () => first());

    expect(Array.makeBy(2000, () => second())).toStrictEqual(draws);
    expect(Array.every(draws, (draw) => draw >= 0 && draw < 1)).toBe(true);
    expect(new Set(draws).size).toBeGreaterThan(1990);
  });

  it("derives a stable seed per member", () => {
    expect(passportSeed("member-1")).toBe(fnv1a32("passport\u001fmember-1"));
    expect(passportSeed("member-1")).toBe(passportSeed("member-1"));
    expect(passportSeed("member-1")).not.toBe(passportSeed("member-2"));
  });

  it("gives every node its own repeatable stream", () => {
    const seed = passportSeed("member-1");

    expect(nodeRandom(seed, "node-a")()).toBe(nodeRandom(seed, "node-a")());
    expect(nodeRandom(seed, "node-a")()).not.toBe(nodeRandom(seed, "node-b")());
    expect(nodeRandom(seed, "node-a")()).not.toBe(nodeRandom(passportSeed("member-2"), "node-a")());
  });
});
