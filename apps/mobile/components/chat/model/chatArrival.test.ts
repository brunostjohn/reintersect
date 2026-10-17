/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  joinArrivals,
  MATERIALISE_SPREAD_MS,
  MATERIALISE_STEP_MS,
  staggerDelay,
} from "./chatArrival";

describe("chip arrival stagger", () => {
  it("steps chips that arrive together and starts a fresh batch on the next tick", async () => {
    const together = [joinArrivals(), joinArrivals(), joinArrivals()];

    expect(together.map(staggerDelay)).toStrictEqual([
      0,
      MATERIALISE_STEP_MS,
      2 * MATERIALISE_STEP_MS,
    ]);

    await Promise.resolve();

    expect(staggerDelay(joinArrivals())).toBe(0);
  });

  it("squeezes a big batch into the spread", () => {
    const batch = Array.from({ length: 13 }, () => joinArrivals());

    expect(batch.map(staggerDelay).at(-1)).toBe(MATERIALISE_SPREAD_MS);
  });
});
