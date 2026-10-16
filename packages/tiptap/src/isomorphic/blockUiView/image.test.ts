import { describe, expect, it } from "vitest";
import { IMAGE_MIN_HEIGHT_PX, imageBox } from "./image.ts";

describe("imageBox", () => {
  it("squares thumbnails whatever their aspect", () => {
    expect(imageBox({ aspect: "16:9", size: "thumb" })).toStrictEqual({
      ratio: 1,
      fit: "cover",
      minHeight: IMAGE_MIN_HEIGHT_PX,
    });
  });

  it("uses fixed aspects as given", () => {
    expect(imageBox({ aspect: "4:3", size: "md" }).ratio).toBeCloseTo(4 / 3);
  });

  it("holds a minimum height until an auto image loads", () => {
    expect(imageBox({ aspect: "auto", size: "full" })).toStrictEqual({
      ratio: undefined,
      fit: "cover",
      minHeight: 48,
    });
  });

  it("clamps extreme auto ratios once the image loads", () => {
    expect(
      imageBox({ aspect: "auto", size: "full", natural: { width: 4000, height: 40 } }).ratio,
    ).toBe(3);
    expect(
      imageBox({ aspect: "auto", size: "full", natural: { width: 40, height: 4000 } }).ratio,
    ).toBe(0.5);
    expect(
      imageBox({ aspect: "auto", size: "md", natural: { width: 800, height: 600 } }).ratio,
    ).toBeCloseTo(4 / 3);
    expect(
      imageBox({ aspect: "auto", size: "md", natural: { width: 0, height: 0 } }).ratio,
    ).toBeUndefined();
  });
});
