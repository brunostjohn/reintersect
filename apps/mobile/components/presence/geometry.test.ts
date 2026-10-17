/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { avatarMaskPath, presenceCutoutPath, presenceDotGeometry } from "./geometry";

describe("presenceDotGeometry", () => {
  it("sizes the dot from the avatar like the web badge", () => {
    const geometry = presenceDotGeometry(40);

    expect(geometry.center).toBeCloseTo(34);
    expect(geometry.dotSize).toBeCloseTo(9);
    expect(geometry.dotOffset).toBeCloseTo(29.5);
    expect(geometry.cutoutRadius).toBeCloseTo(6.25);
  });

  it("keeps the dot and its gap legible on small avatars", () => {
    const geometry = presenceDotGeometry(24);

    expect(geometry.dotSize).toBeCloseTo(5);
    expect(geometry.dotOffset).toBeCloseTo(17.9);
    expect(geometry.cutoutRadius).toBeCloseTo(4.25);
  });

  it("scales the gap with large avatars", () => {
    const geometry = presenceDotGeometry(80);

    expect(geometry.dotSize).toBeCloseTo(18.4);
    expect(geometry.dotOffset).toBeCloseTo(58.8);
  });
});

describe("presence masks", () => {
  it("covers the whole avatar when there is no dot", () => {
    expect(avatarMaskPath(32)).toBe("M0 0H32V32H0Z");
  });

  it("cuts a circle around the dot centre", () => {
    expect(presenceCutoutPath(40)).toBe(
      "M0 0H40V40H0ZM27.75 34a6.25 6.25 0 1 0 12.5 0a6.25 6.25 0 1 0 -12.5 0Z",
    );
  });
});
