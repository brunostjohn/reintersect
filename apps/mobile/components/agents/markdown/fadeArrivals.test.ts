/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { stampArrivals } from "./fadeArrivals";

describe("stampArrivals", () => {
  it("stamps only the words that just arrived", () => {
    const first = stampArrivals({ arrivals: [], count: 2, now: 100 });

    expect(stampArrivals({ arrivals: first, count: 4, now: 200 })).toEqual([100, 100, 200, 200]);
  });

  it("keeps the same arrivals when nothing new arrived", () => {
    const arrivals = [100, 100];

    expect(stampArrivals({ arrivals, count: 2, now: 300 })).toBe(arrivals);
  });

  it("stamps words that arrive after the text leaf shrank", () => {
    const shrunk = stampArrivals({ arrivals: [100, 100, 100], count: 1, now: 200 });

    expect(shrunk).toEqual([100]);
    expect(stampArrivals({ arrivals: shrunk, count: 3, now: 300 })).toEqual([100, 300, 300]);
  });
});
