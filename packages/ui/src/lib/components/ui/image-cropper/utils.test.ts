import { describe, expect, it } from "vitest";
import { capOutputDimensions } from "./utils";

describe("capOutputDimensions", () => {
  it("keeps dimensions that already fit inside the cap", () => {
    expect(capOutputDimensions({ width: 400, height: 300, maxOutputSize: 512 })).toEqual({
      width: 400,
      height: 300,
    });
  });

  it("keeps dimensions when no cap is supplied", () => {
    expect(capOutputDimensions({ width: 4000, height: 3000 })).toEqual({
      width: 4000,
      height: 3000,
    });
  });

  it("scales a landscape crop until the width equals the cap", () => {
    expect(capOutputDimensions({ width: 4000, height: 2000, maxOutputSize: 512 })).toEqual({
      width: 512,
      height: 256,
    });
  });

  it("scales a portrait crop until the height equals the cap", () => {
    expect(capOutputDimensions({ width: 2000, height: 4000, maxOutputSize: 512 })).toEqual({
      width: 256,
      height: 512,
    });
  });

  it("rounds the scaled shorter side to whole pixels", () => {
    expect(capOutputDimensions({ width: 3000, height: 1234, maxOutputSize: 512 })).toEqual({
      width: 512,
      height: 211,
    });
  });

  it("never upscales a crop sitting exactly on the cap", () => {
    expect(capOutputDimensions({ width: 512, height: 200, maxOutputSize: 512 })).toEqual({
      width: 512,
      height: 200,
    });
  });

  it("preserves the banner aspect ratio at the banner cap", () => {
    expect(capOutputDimensions({ width: 4400, height: 900, maxOutputSize: 2560 })).toEqual({
      width: 2560,
      height: 524,
    });
  });

  it("keeps an extreme aspect ratio at a minimum of one pixel", () => {
    expect(capOutputDimensions({ width: 10_000, height: 4, maxOutputSize: 512 })).toEqual({
      width: 512,
      height: 1,
    });
  });
});
