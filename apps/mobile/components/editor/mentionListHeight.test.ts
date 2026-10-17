/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { mentionListHeight } from "./mentionListHeight";

const base = { limit: 192, padding: 4, rowEstimate: 48 };

describe("mentionListHeight", () => {
  it("hugs short content", () => {
    expect(mentionListHeight({ ...base, heights: [48, 48], contentHeight: 100 })).toBe(100);
  });

  it("estimates unmeasured content from the row count", () => {
    expect(mentionListHeight({ ...base, heights: [0, 0], contentHeight: null })).toBe(100);
  });

  it("mixes measured rows with the estimate for rows not measured yet", () => {
    expect(mentionListHeight({ ...base, heights: [60, 0], contentHeight: null })).toBe(112);
  });

  it("snaps tall content to the whole rows that fit", () => {
    expect(mentionListHeight({ ...base, heights: [60, 60, 60, 60], contentHeight: 244 })).toBe(184);
  });

  it("snaps from a measured prefix once it passes the limit", () => {
    expect(
      mentionListHeight({ ...base, heights: [60, 60, 60, 60, 0, 0], contentHeight: 364 }),
    ).toBe(184);
  });

  it("falls back to the limit while the measured prefix is too short to decide", () => {
    expect(mentionListHeight({ ...base, heights: [60, 0, 0, 0, 0], contentHeight: 304 })).toBe(192);
  });

  it("falls back to the limit when even the first row is taller than the room", () => {
    expect(mentionListHeight({ ...base, heights: [300], contentHeight: 304 })).toBe(192);
  });
});
