/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { bannerCrop } from "./bannerCrop";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/memberProfile"),
);

describe("bannerCrop", () => {
  it("takes the centred 5:2 band from a tall photo", () => {
    expect(bannerCrop({ width: 3000, height: 4000 })).toEqual({
      originX: 0,
      originY: 1400,
      width: 3000,
      height: 1200,
    });
  });

  it("takes the centred 5:2 window from a wide panorama", () => {
    expect(bannerCrop({ width: 6000, height: 1000 })).toEqual({
      originX: 1750,
      originY: 0,
      width: 2500,
      height: 1000,
    });
  });

  it("leaves an image that is already 5:2 whole", () => {
    expect(bannerCrop({ width: 1500, height: 600 })).toEqual({
      originX: 0,
      originY: 0,
      width: 1500,
      height: 600,
    });
  });
});
