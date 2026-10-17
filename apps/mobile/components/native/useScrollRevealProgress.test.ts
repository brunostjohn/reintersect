/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { scrollRevealProgress } from "./useScrollRevealProgress";

jest.mock("react-native-reanimated", () => ({ useDerivedValue: jest.fn() }));

describe("scrollRevealProgress", () => {
  it("stays at zero before the reveal starts", () => {
    expect(scrollRevealProgress(-100, 40, 32)).toBe(0);
    expect(scrollRevealProgress(40, 40, 32)).toBe(0);
  });

  it("follows the offset continuously across the reveal distance", () => {
    expect(scrollRevealProgress(48, 40, 32)).toBe(0.25);
    expect(scrollRevealProgress(56, 40, 32)).toBe(0.5);
  });

  it("holds at one once the distance is covered", () => {
    expect(scrollRevealProgress(72, 40, 32)).toBe(1);
    expect(scrollRevealProgress(400, 40, 32)).toBe(1);
  });

  it("steps at the start when the distance is empty", () => {
    expect(scrollRevealProgress(39, 40, 0)).toBe(0);
    expect(scrollRevealProgress(40, 40, 0)).toBe(1);
  });
});
