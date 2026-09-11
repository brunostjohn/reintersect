import { describe, expect, it } from "vitest";
import { entranceRise, staggeredEntrance } from "./entrance";

describe("entranceRise", () => {
  it("removes the transform once settled", () => {
    expect(entranceRise(1)).toBeUndefined();
    expect(entranceRise(1.2)).toBeUndefined();
  });

  it("rises by the requested distance", () => {
    expect(entranceRise(0)).toBe("translateY(6px)");
    expect(entranceRise(0, 12)).toBe("translateY(12px)");
    expect(entranceRise(0.5)).toBe("translateY(3px)");
  });
});

describe("staggeredEntrance", () => {
  const options = { durationMs: 300, stepMs: 40 };

  it("holds later rows until their offset", () => {
    expect(staggeredEntrance({ ...options, progress: 0, index: 2 })).toBe(0);
    expect(staggeredEntrance({ ...options, progress: 79 / 300, index: 2 })).toBe(0);
    expect(staggeredEntrance({ ...options, progress: 81 / 300, index: 2 })).toBeGreaterThan(0);
  });

  it("settles every row exactly when the reveal completes", () => {
    for (const index of [0, 1, 2, 5]) {
      expect(staggeredEntrance({ ...options, progress: 1, index })).toBe(1);
      expect(staggeredEntrance({ ...options, progress: 0.99, index })).toBeLessThan(1);
    }
  });

  it("is monotonic in progress", () => {
    const samples = Array.from({ length: 31 }, (_, step) =>
      staggeredEntrance({ ...options, progress: step / 30, index: 1 }),
    );

    expect(samples.every((value, step) => step === 0 || value >= samples[step - 1])).toBe(true);
  });
});
