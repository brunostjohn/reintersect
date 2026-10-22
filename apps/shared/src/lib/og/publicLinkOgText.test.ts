import type { TitleScale } from "./publicLinkOgText";
import type { OgTextMeasure } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { graphemeCount } from "./ogTextMeasure";
import { ogTitle } from "./publicLinkOgText";

const HALF_EM: OgTextMeasure = (text) => graphemeCount(text) * 0.5;

const scale = (width: number, steps: TitleScale["steps"]): TitleScale => ({
  width,
  weight: 600,
  tracking: 0,
  steps,
});

describe("ogTitle", () => {
  it("steps down to the first size whose line budget fits, then narrows to the text", () => {
    const title = ogTitle("aaaa bbbb cccc dddd", {
      scale: scale(100, [
        { size: 20, lines: 1 },
        { size: 10, lines: 2 },
      ]),
      measure: HALF_EM,
    });

    expect(title).toEqual({
      text: "aaaa bbbb cccc dddd",
      size: 10,
      lines: 2,
      tracking: 0,
      width: 96,
    });
  });

  it("narrows a wrapped title until its lines balance", () => {
    const title = ogTitle("aaaa bbbb cccc dddd", {
      scale: scale(60, [{ size: 10, lines: 2 }]),
      measure: HALF_EM,
    });

    expect(title).toMatchObject({ size: 10, lines: 2, width: 46 });
  });

  it("breaks after a hyphen inside a word instead of overflowing the box", () => {
    const title = ogTitle("aaaa-bbbb", {
      scale: scale(30, [{ size: 10, lines: 2 }]),
      measure: HALF_EM,
    });

    expect(title).toMatchObject({ size: 10, lines: 2 });
    expect(title.width).toBeLessThan(30);
  });

  it("falls back to the smallest step across the full width when nothing fits", () => {
    const title = ogTitle("aaaa bbbb cccc dddd eeee ffff gggg", {
      scale: scale(60, [
        { size: 20, lines: 2 },
        { size: 16, lines: 3 },
      ]),
      measure: HALF_EM,
    });

    expect(title).toMatchObject({ size: 16, lines: 3, width: 60 });
  });

  it("keeps a spaced dash with the word before it and collapses runs of spaces", () => {
    const { text } = ogTitle("  Acme  - the   plan ", {
      scale: scale(100, [{ size: 10, lines: 2 }]),
      measure: HALF_EM,
    });

    expect(text).toBe("Acme - the plan");
  });
});
