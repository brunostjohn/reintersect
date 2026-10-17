/// <reference types="jest" />
import { ATTACHMENT_IMAGE_WIDTHS, BANNER_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { PixelRatio } from "react-native";
import { imageVariantWidth } from "./imageSizing";

afterEach(() => jest.restoreAllMocks());

describe("imageVariantWidth", () => {
  it.each([
    [1, 240, 320],
    [2, 240, 768],
    [3, 240, 768],
    [4, 240, 1536],
    [3, 390, 1536],
    [2, 1024, 2560],
    [3, 1024, 2560],
  ])("uses a generated rung for %sx density at %s points", (density, layoutWidth, expected) => {
    jest.spyOn(PixelRatio, "get").mockReturnValue(density);

    expect(imageVariantWidth({ layoutWidth, widths: ATTACHMENT_IMAGE_WIDTHS })).toBe(expected);
  });

  it("rounds up rather than letting the endpoint round a physical width down", () => {
    jest.spyOn(PixelRatio, "get").mockReturnValue(3);

    expect(imageVariantWidth({ layoutWidth: 256, widths: ATTACHMENT_IMAGE_WIDTHS })).toBe(768);
    expect(imageVariantWidth({ layoutWidth: 257, widths: ATTACHMENT_IMAGE_WIDTHS })).toBe(1536);
    expect(imageVariantWidth({ layoutWidth: 390, widths: BANNER_IMAGE_WIDTHS })).toBe(2048);
  });
});
