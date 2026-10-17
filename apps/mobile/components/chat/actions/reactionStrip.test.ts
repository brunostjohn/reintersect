/// <reference types="jest" />

import { supportsReactionStrip } from "./reactionStrip";

describe("supportsReactionStrip", () => {
  it.each(["16.4", "17.5", "18.3", "25.9"])("shows the strip on iOS %s", (version) => {
    expect(supportsReactionStrip({ os: "ios", version })).toBe(true);
  });

  it.each(["26.0", "26.1", "27.0"])("hides the strip on iOS %s", (version) => {
    expect(supportsReactionStrip({ os: "ios", version })).toBe(false);
  });

  it("hides the strip when the iOS version can't be read", () => {
    expect(supportsReactionStrip({ os: "ios", version: "" })).toBe(false);
  });

  it("hides the strip off iOS", () => {
    expect(supportsReactionStrip({ os: "android", version: 34 })).toBe(false);
  });
});
