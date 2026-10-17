/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { REVEAL_INTERACTIVE_AT, revealStage } from "./useRevealStage";

jest.mock("react-native-reanimated", () => ({ useAnimatedReaction: jest.fn() }));
jest.mock("react-native-worklets", () => ({ scheduleOnRN: jest.fn() }));

describe("revealStage", () => {
  it("stays hidden until the reveal starts", () => {
    expect(revealStage(-0.2)).toBe("hidden");
    expect(revealStage(0)).toBe("hidden");
  });

  it("materializes without taking touches while revealing", () => {
    expect(revealStage(0.01)).toBe("revealing");
    expect(revealStage(REVEAL_INTERACTIVE_AT - 0.01)).toBe("revealing");
  });

  it("takes touches from the interactive point on", () => {
    expect(revealStage(REVEAL_INTERACTIVE_AT)).toBe("shown");
    expect(revealStage(1)).toBe("shown");
  });
});
