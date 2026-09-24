import { describe, expect, it } from "@effect/vitest";
import {
  SINGLE_LINE_TEXT_LIMIT,
  singleLineText,
  withoutTypographicDashes,
} from "#schema/singleLineText";

describe("withoutTypographicDashes", () => {
  it("turns every em and en dash into a plain hyphen and leaves hyphens alone", () => {
    expect(withoutTypographicDashes("#1691 \u2014 make agent conversations purple")).toBe(
      "#1691 - make agent conversations purple",
    );
    expect(withoutTypographicDashes("2024\u20132025, re-run")).toBe("2024-2025, re-run");
  });
});

describe("singleLineText", () => {
  it("never lets a typographic dash through", () => {
    expect(singleLineText("Rollout \u2014 phase one")).toBe("Rollout - phase one");
  });

  it("folds line breaks, tabs and runs of spaces into single spaces", () => {
    expect(singleLineText("## Rollout\n\n- mobile first\n\t- desktop  next")).toBe(
      "## Rollout - mobile first - desktop next",
    );
  });

  it("answers an empty string for nothing to read", () => {
    expect(singleLineText(null)).toBe("");
    expect(singleLineText(undefined)).toBe("");
    expect(singleLineText("   \n\n  ")).toBe("");
  });

  it("bounds the result at the limit it was given", () => {
    expect(singleLineText("one two three", 7)).toBe("one two");
    expect(singleLineText("a\n".repeat(SINGLE_LINE_TEXT_LIMIT)).length).toBe(
      SINGLE_LINE_TEXT_LIMIT,
    );
  });
});
