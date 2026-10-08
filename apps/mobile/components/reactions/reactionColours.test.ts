/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { reactionChipColours } from "./reactionColours";

const MAP = {
  backgroundStyle: ["#773aed", "#9068f7"],
  borderStyleReacted: ["#6828d9", "#773aed"],
  borderStyleUnreacted: ["#c2b5fda0"],
  textStyle: "#ffffff",
};

describe("reactionChipColours", () => {
  it("tints a resting chip with the emoji gradient and no edge", () => {
    expect(reactionChipColours({ colourMap: MAP, isReacted: false, scheme: "light" })).toEqual({
      edgeColour: null,
      gradient: ["#773aed", "#9068f7"],
      tintOpacity: 0.2,
    });
    expect(reactionChipColours({ colourMap: MAP, isReacted: false, scheme: "dark" })).toEqual({
      edgeColour: null,
      gradient: ["#773aed", "#9068f7"],
      tintOpacity: 0.175,
    });
  });

  it("mixes the first reacted stop into the background in light mode with a light tint", () => {
    expect(reactionChipColours({ colourMap: MAP, isReacted: true, scheme: "light" })).toEqual({
      edgeColour: "rgba(142, 94, 227, 1)",
      gradient: ["#773aed", "#9068f7"],
      tintOpacity: 0.25,
    });
  });

  it("mixes the first reacted stop into half-strength label in dark mode", () => {
    expect(reactionChipColours({ colourMap: MAP, isReacted: true, scheme: "dark" })).toEqual({
      edgeColour: "rgba(131, 78, 224, 0.85)",
      gradient: ["#773aed", "#9068f7"],
      tintOpacity: 0.3,
    });
  });

  it("falls back to a half-strength foreground edge without a colour map", () => {
    expect(reactionChipColours({ colourMap: undefined, isReacted: true, scheme: "light" })).toEqual(
      { edgeColour: "rgba(107, 107, 109, 0.625)", gradient: null, tintOpacity: 0.25 },
    );
    expect(reactionChipColours({ colourMap: undefined, isReacted: true, scheme: "dark" })).toEqual({
      edgeColour: "rgba(255, 255, 255, 0.5)",
      gradient: null,
      tintOpacity: 0.3,
    });
  });

  it("repeats a single background stop so the gradient stays valid", () => {
    expect(
      reactionChipColours({
        colourMap: { ...MAP, backgroundStyle: ["#aa0503"] },
        isReacted: false,
        scheme: "light",
      }).gradient,
    ).toEqual(["#aa0503", "#aa0503"]);
  });
});
