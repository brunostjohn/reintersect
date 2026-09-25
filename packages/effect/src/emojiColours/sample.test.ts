import { describe, expect, it } from "@effect/vitest";
import {
  COLOUR_THIEF_MIN_ALPHA,
  COLOUR_THIEF_QUALITY,
  COLOUR_THIEF_WHITE_THRESHOLD,
  sampleColourThiefPixels,
} from "./sample";

const rgba = (...pixels: ReadonlyArray<ReadonlyArray<number>>) => Uint8Array.from(pixels.flat());

describe("sampleColourThiefPixels", () => {
  it("keeps opaque pixels at the minimum alpha and drops those below it", () => {
    const pixels = rgba(
      [10, 20, 30, COLOUR_THIEF_MIN_ALPHA],
      [40, 50, 60, COLOUR_THIEF_MIN_ALPHA - 1],
      [70, 80, 90, 255],
    );

    expect(sampleColourThiefPixels({ pixels, pixelCount: 3, quality: 1 })).toStrictEqual([
      [10, 20, 30],
      [70, 80, 90],
    ]);
  });

  it("drops only pixels whose every channel is above the white threshold", () => {
    const above = COLOUR_THIEF_WHITE_THRESHOLD + 1;
    const pixels = rgba(
      [above, above, above, 255],
      [COLOUR_THIEF_WHITE_THRESHOLD, above, above, 255],
      [above, above, COLOUR_THIEF_WHITE_THRESHOLD, 255],
    );

    expect(sampleColourThiefPixels({ pixels, pixelCount: 3, quality: 1 })).toStrictEqual([
      [COLOUR_THIEF_WHITE_THRESHOLD, above, above],
      [above, above, COLOUR_THIEF_WHITE_THRESHOLD],
    ]);
  });

  it("strides by the quality", () => {
    const pixels = Uint8Array.from({ length: 25 * 4 }, (_, index) =>
      index % 4 === 3 ? 255 : Math.floor(index / 4),
    );

    expect(
      sampleColourThiefPixels({ pixels, pixelCount: 25, quality: COLOUR_THIEF_QUALITY }),
    ).toStrictEqual([
      [0, 0, 0],
      [10, 10, 10],
      [20, 20, 20],
    ]);
  });

  it("treats a missing alpha byte at the end of a short buffer as opaque", () => {
    const pixels = rgba([1, 2, 3, 0], [4, 5, 6]);

    expect(sampleColourThiefPixels({ pixels, pixelCount: 2, quality: 1 })).toStrictEqual([
      [4, 5, 6],
    ]);
  });

  it("samples nothing when there are no pixels", () => {
    expect(
      sampleColourThiefPixels({ pixels: new Uint8Array(), pixelCount: 0, quality: 10 }),
    ).toStrictEqual([]);
  });
});
