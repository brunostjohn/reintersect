/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  PANE_OFFSET_UNRESOLVED,
  paneCoveredAt,
  paneHeaderCovered,
  paneScrollOffset,
} from "./paneCollapse";

const covered = (overrides: Partial<Parameters<typeof paneHeaderCovered>[0]> = {}) =>
  paneHeaderCovered({ listed: true, headless: false, offset: 0, coveredAt: 80, ...overrides });

describe("paneCoveredAt", () => {
  it("puts the line where the block's bottom enters the edge band", () => {
    expect(paneCoveredAt({ startSlot: 0, blockBottom: 120, edgeDepth: 40 })).toBe(80);
    expect(paneCoveredAt({ startSlot: 16, blockBottom: 120, edgeDepth: 40 })).toBe(96);
  });

  it("never moves the line above the top of the list", () => {
    expect(paneCoveredAt({ startSlot: 0, blockBottom: 24, edgeDepth: 40 })).toBe(0);
  });
});

describe("paneHeaderCovered", () => {
  it("keeps the circle pill while the header block is clear of the band", () => {
    expect(covered()).toBe(false);
    expect(covered({ offset: 80 })).toBe(false);
  });

  it("swaps to the conversation pill once the block scrolls past the line", () => {
    expect(covered({ offset: 81 })).toBe(true);
    expect(covered({ offset: 900 })).toBe(true);
  });

  it("swaps back when the list returns to the top", () => {
    expect(covered({ offset: -40 })).toBe(false);
  });

  it("stays on the circle pill at rest even with an empty block line", () => {
    expect(covered({ coveredAt: 0 })).toBe(false);
  });

  it("shows the conversation pill at once when the head of the conversation is not loaded", () => {
    expect(covered({ headless: true })).toBe(true);
  });

  it("keeps the circle pill until the list is showing rows", () => {
    expect(covered({ listed: false, headless: true, offset: 900 })).toBe(false);
  });
});

describe("paneScrollOffset", () => {
  it("falls back to the reported offset until the native offset arrives", () => {
    expect(paneScrollOffset({ native: PANE_OFFSET_UNRESOLVED, reported: 120 })).toBe(120);
  });

  it("prefers the native offset once it has arrived, including the top", () => {
    expect(paneScrollOffset({ native: 96, reported: 120 })).toBe(96);
    expect(paneScrollOffset({ native: 0, reported: 120 })).toBe(0);
  });
});
