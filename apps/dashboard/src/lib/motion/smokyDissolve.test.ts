import { describe, expect, it } from "vitest";
import { makeEaseSampler } from "$lib/motion/smokyDissolve";
import {
  computeLatticeOffsets,
  LATTICE_STEP_PX,
  sampleNoise,
  seedNoiseField,
} from "$lib/motion/smokyDissolveKernels";

const latticeOptions = (displacementPx: number) => {
  const latticeWidth = 8;
  const latticeHeight = 8;
  const cells = latticeWidth * latticeHeight;

  return {
    noise: seedNoiseField(4),
    offsetsX: new Float32Array(cells),
    offsetsY: new Float32Array(cells),
    latticeWidth,
    latticeHeight,
    padDevice: LATTICE_STEP_PX * 2,
    pixelRatio: 2,
    displacementPx,
    driftX: 0,
    driftY: 0,
  };
};

describe("makeEaseSampler", () => {
  it("passes through the identity curve for linear", () => {
    const linear = makeEaseSampler("linear");

    expect(linear(0)).toBe(0);
    expect(linear(1)).toBe(1);
    expect(linear(0.25)).toBeCloseTo(0.25, 3);
    expect(linear(0.5)).toBeCloseTo(0.5, 3);
  });

  it("front-loads the warp curve so most displacement lands early", () => {
    const warp = makeEaseSampler("cubic-bezier(0.22, 1, 0.36, 1)");

    expect(warp(0)).toBe(0);
    expect(warp(1)).toBe(1);
    expect(warp(0.25)).toBeGreaterThan(0.6);
    expect(warp(0.5)).toBeGreaterThan(warp(0.25));
  });

  it("holds back the blur and gravity curves relative to linear", () => {
    const easeIn = makeEaseSampler("ease-in");
    const easeOut = makeEaseSampler("ease-out");

    expect(easeIn(0.5)).toBeLessThan(0.5);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
  });

  it("clamps outside the unit interval and falls back to ease for junk", () => {
    const junk = makeEaseSampler("not-an-easing");
    const ease = makeEaseSampler("ease");

    expect(junk(-1)).toBe(0);
    expect(junk(2)).toBe(1);
    expect(junk(0.4)).toBeCloseTo(ease(0.4), 6);
  });
});

describe("seedNoiseField", () => {
  it("is deterministic for a seed and bounded to the signed unit range", () => {
    const first = seedNoiseField(4);
    const second = seedNoiseField(4);

    expect([...first.x]).toStrictEqual([...second.x]);
    expect([...first.y]).toStrictEqual([...second.y]);
    expect(Math.max(...first.x, ...first.y)).toBeLessThan(1);
    expect(Math.min(...first.x, ...first.y)).toBeGreaterThanOrEqual(-1);
  });

  it("gives a different field for a different seed", () => {
    expect([...seedNoiseField(9).x]).not.toStrictEqual([...seedNoiseField(4).x]);
  });
});

describe("sampleNoise", () => {
  it("stays bounded and varies smoothly across neighbouring pixels", () => {
    const { x } = seedNoiseField(4);
    const here = sampleNoise(x, 40, 24);
    const nearby = sampleNoise(x, 40.5, 24);

    expect(Math.abs(here)).toBeLessThanOrEqual(1);
    expect(Math.abs(nearby - here)).toBeLessThan(0.2);
  });

  it("repeats for the same coordinates", () => {
    const { y } = seedNoiseField(4);

    expect(sampleNoise(y, 12.5, -7.25)).toBe(sampleNoise(y, 12.5, -7.25));
  });
});

describe("computeLatticeOffsets", () => {
  it("leaves the lattice untouched while the warp displacement is zero", () => {
    const options = latticeOptions(0);

    computeLatticeOffsets(options);

    expect([...options.offsetsX].every((offset) => offset === 0)).toBe(true);
    expect([...options.offsetsY].every((offset) => offset === 0)).toBe(true);
  });

  it("bounds every offset by half the displacement in device pixels", () => {
    const options = latticeOptions(30);
    const bound = (30 / 2) * options.pixelRatio;

    computeLatticeOffsets(options);

    expect(Math.max(...options.offsetsX.map(Math.abs))).toBeLessThanOrEqual(bound);
    expect(Math.max(...options.offsetsY.map(Math.abs))).toBeLessThanOrEqual(bound);
    expect(Math.max(...options.offsetsX.map(Math.abs))).toBeGreaterThan(0);
  });

  it("shifts the field when the churn drift advances", () => {
    const still = latticeOptions(30);
    const drifted = { ...latticeOptions(30), driftY: 12 };

    computeLatticeOffsets(still);
    computeLatticeOffsets(drifted);

    expect([...drifted.offsetsY]).not.toStrictEqual([...still.offsetsY]);
  });
});
