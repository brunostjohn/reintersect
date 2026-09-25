import { describe, expect, it } from "vitest";
import { colourMapBackgroundStyle, colourMapEdgeColour } from "./useEmojiColour.svelte";

const MAP = {
  backgroundStyle: ["#773aed", "#9068f7"],
  textStyle: "#ffffff",
  borderStyleReacted: ["#6828d9", "#773aed"],
  borderStyleUnreacted: ["#c2b5fd"],
};

describe("colourMapBackgroundStyle", () => {
  it("renders the background stops as a diagonal gradient", () => {
    expect(colourMapBackgroundStyle(MAP)).toBe(
      "background: linear-gradient(to right bottom, #773aed, #9068f7)",
    );
  });

  it("renders nothing without a colour map", () => {
    expect(colourMapBackgroundStyle(null)).toBe("");
    expect(colourMapBackgroundStyle(undefined)).toBe("");
  });
});

describe("colourMapEdgeColour", () => {
  it("takes the first reacted border colour", () => {
    expect(colourMapEdgeColour(MAP)).toBe("#6828d9");
  });

  it("has no edge without a colour map", () => {
    expect(colourMapEdgeColour(null)).toBeUndefined();
  });
});
