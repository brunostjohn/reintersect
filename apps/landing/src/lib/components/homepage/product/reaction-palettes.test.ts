import { describe, expect, it } from "vitest";
import { REACTION_PALETTES, reactionBorder, reactionCountColour } from "./reaction-palettes";

describe("reactionBorder", () => {
  it("reproduces the thumbs up gradient the demo chip used to hardcode", () => {
    expect(reactionBorder("👍")).toBe("#fcd46378, #c16e0d78, #f9c13078");
  });

  it("dims the party emoji stops by the unreacted multiplier", () => {
    expect(reactionBorder("🥳")).toBe("#f6ae2278, #71373d78, #f7ebbf78");
  });
});

describe("reactionCountColour", () => {
  it("returns the dashboard text colour for each emoji", () => {
    expect(reactionCountColour("👍")).toBe("#ffff96");
    expect(reactionCountColour("🥳")).toBe("#ffffec");
  });
});

describe("REACTION_PALETTES", () => {
  it("keeps three unreacted stops at the source alpha for every emoji", () => {
    for (const palette of Object.values(REACTION_PALETTES)) {
      expect(palette.borderStyleUnreacted).toHaveLength(3);
      for (const stop of palette.borderStyleUnreacted) {
        expect(stop.endsWith("a0")).toBe(true);
      }
    }
  });
});
