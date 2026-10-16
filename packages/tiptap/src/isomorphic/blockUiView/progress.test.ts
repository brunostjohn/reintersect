import { describe, expect, it } from "vitest";
import { progressView } from "./progress.ts";

describe("progressView", () => {
  it("shows a bare percent without a max", () => {
    expect(progressView({ value: 35, hydrated: false })).toStrictEqual({
      fraction: 0.35,
      text: "35%",
      percent: "35%",
      spoken: "35%",
    });
  });

  it("derives the text from the value and max and speaks both", () => {
    expect(progressView({ value: 3, max: 8, hydrated: false })).toStrictEqual({
      fraction: 0.375,
      text: "3 of 8",
      percent: "38%",
      spoken: "3 of 8, 38%",
    });
    expect(progressView({ value: 1200, max: 4000, unit: "files", hydrated: false })).toMatchObject({
      text: "1,200 of 4,000 files",
    });
  });

  it("clamps the bar fill to the track", () => {
    expect(progressView({ value: 140, max: 100, hydrated: false }).fraction).toBe(1);
    expect(progressView({ value: 0.004, max: 100, hydrated: false })).toMatchObject({
      fraction: 0.000_04,
      percent: "0%",
    });
  });
});
