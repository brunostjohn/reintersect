import { describe, expect, it } from "vitest";
import { overflowsLine, wrappedLineCount } from "./textFit";

const measure = (text: string) => text.length * 10;

describe("overflowsLine", () => {
  it("reports text wider than the line, with half a pixel of slack", () => {
    expect(overflowsLine({ text: "Big section title", width: 170, measure })).toBe(false);
    expect(overflowsLine({ text: "Big section title", width: 169.6, measure })).toBe(false);
    expect(overflowsLine({ text: "Big section title", width: 160, measure })).toBe(true);
  });
});

describe("wrappedLineCount", () => {
  it("packs whole words greedily into lines of the given width", () => {
    expect(wrappedLineCount({ text: "", width: 100, measure })).toBe(0);
    expect(wrappedLineCount({ text: "ship it", width: 100, measure })).toBe(1);
    expect(wrappedLineCount({ text: "ship a service to prod", width: 100, measure })).toBe(3);
  });

  it("adds lines for a single word longer than the width", () => {
    expect(wrappedLineCount({ text: "a supercalifragilistic word", width: 100, measure })).toBe(4);
  });
});
