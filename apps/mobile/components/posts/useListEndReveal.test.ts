/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { AT_END_PX, AWAY_MIN_PX } from "@/hooks/chat/chatViewport";
import { endRevealProgress } from "./useListEndReveal";

jest.mock("react-native-reanimated", () => ({}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const VIEWPORT = 800;

describe("endRevealProgress", () => {
  it("is hidden at the end and in the bounce past it", () => {
    expect(endRevealProgress({ distance: -34, viewportHeight: VIEWPORT })).toBe(0);
    expect(endRevealProgress({ distance: AT_END_PX, viewportHeight: VIEWPORT })).toBe(0);
  });

  it("follows the distance from the end", () => {
    const halfway = AT_END_PX + (VIEWPORT / 2 - AT_END_PX) / 2;

    expect(endRevealProgress({ distance: halfway, viewportHeight: VIEWPORT })).toBeCloseTo(0.5);
  });

  it("is fully shown where the chat shows its scroll to latest button", () => {
    expect(endRevealProgress({ distance: VIEWPORT / 2, viewportHeight: VIEWPORT })).toBe(1);
    expect(endRevealProgress({ distance: VIEWPORT * 4, viewportHeight: VIEWPORT })).toBe(1);
  });

  it("keeps the chat's minimum distance on a short viewport", () => {
    expect(endRevealProgress({ distance: AWAY_MIN_PX, viewportHeight: 40 })).toBe(1);
  });
});
