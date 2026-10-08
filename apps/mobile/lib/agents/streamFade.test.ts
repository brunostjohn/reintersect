/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  fadeProgress,
  fadeRuns,
  isFading,
  WORD_FADE_MS,
  withArrivals,
  wordsOf,
} from "./streamFade";

describe("stream word fade", () => {
  it("splits text into words that keep their trailing space", () => {
    expect(wordsOf("Hello there,  friend")).toEqual(["Hello ", "there,  ", "friend"]);
    expect(wordsOf("")).toEqual([]);
  });

  it("stamps only the words that just arrived", () => {
    const first = withArrivals([], 2, 1000);

    expect(withArrivals(first, 4, 1200)).toEqual([1000, 1000, 1200, 1200]);
    expect(withArrivals(first, 1, 1200)).toBe(first);
  });

  it("joins settled words and groups the fading tail by arrival", () => {
    const words = ["One ", "two ", "three ", "four"];
    const arrivals = [0, 0, 900, 950];

    expect(fadeRuns({ words, arrivals, now: 1000 })).toEqual([
      { text: "One two ", arrivedAt: undefined },
      { text: "three ", arrivedAt: 900 },
      { text: "four", arrivedAt: 950 },
    ]);
    expect(fadeRuns({ words, arrivals, now: 1000 + WORD_FADE_MS })).toEqual([
      { text: "One two three four", arrivedAt: undefined },
    ]);
  });

  it("runs the fade over 500ms", () => {
    expect(WORD_FADE_MS).toBe(500);
    expect(fadeProgress(1000, 1250)).toBe(0.5);
    expect(fadeProgress(1000, 2000)).toBe(1);
    expect(isFading([1000], 1499)).toBe(true);
    expect(isFading([1000], 1500)).toBe(false);
  });
});
