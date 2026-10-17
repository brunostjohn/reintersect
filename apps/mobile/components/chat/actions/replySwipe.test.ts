/// <reference types="jest" />

import { replySwipeArmed, replySwipeOffset, replySwipeProgress } from "./replySwipe";

describe("replySwipeOffset", () => {
  it("ignores a rightward pull", () => {
    expect(replySwipeOffset({ pull: -30, reduceMotion: false })).toBe(0);
  });

  it("follows the finger up to the threshold", () => {
    expect(replySwipeOffset({ pull: 40, reduceMotion: false })).toBe(40);
    expect(replySwipeOffset({ pull: 56, reduceMotion: false })).toBe(56);
  });

  it("resists past the threshold along a band that approaches 72pt", () => {
    expect(replySwipeOffset({ pull: 76, reduceMotion: false })).toBeCloseTo(60.4, 1);
    expect(replySwipeOffset({ pull: 109, reduceMotion: false })).toBeCloseTo(64.0, 1);
    expect(replySwipeOffset({ pull: 400, reduceMotion: false })).toBeCloseTo(69.9, 1);
    expect(replySwipeOffset({ pull: 10_000, reduceMotion: false })).toBeLessThan(72);
  });

  it("holds at the threshold without the rubber band under Reduce Motion", () => {
    expect(replySwipeOffset({ pull: 40, reduceMotion: true })).toBe(40);
    expect(replySwipeOffset({ pull: 120, reduceMotion: true })).toBe(56);
  });
});

describe("replySwipeArmed", () => {
  it("arms once the pull reaches the threshold", () => {
    expect(replySwipeArmed(55)).toBe(false);
    expect(replySwipeArmed(56)).toBe(true);
  });
});

describe("replySwipeProgress", () => {
  it("reveals the reply arrow with the offset and clamps at full", () => {
    expect(replySwipeProgress(0)).toBe(0);
    expect(replySwipeProgress(28)).toBe(0.5);
    expect(replySwipeProgress(72)).toBe(1);
  });
});
