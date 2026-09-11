import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bayer8,
  ringRadius,
  STANDIN_BRIGHT_LEVELS,
  STANDIN_DEEP_LEVELS,
  STANDIN_LAYERS,
  tileDataUri,
  tilePath,
} from "./standin";

const STANDARD_BAYER_8 = [
  [0, 32, 8, 40, 2, 34, 10, 42],
  [48, 16, 56, 24, 50, 18, 58, 26],
  [12, 44, 4, 36, 14, 46, 6, 38],
  [60, 28, 52, 20, 62, 30, 54, 22],
  [3, 35, 11, 43, 1, 33, 9, 41],
  [51, 19, 59, 27, 49, 17, 57, 25],
  [15, 47, 7, 39, 13, 45, 5, 37],
  [63, 31, 55, 23, 61, 29, 53, 21],
];

const EXPECTED_DEEP_RADII = [
  80.07, 69.18, 61.81, 55.71, 50.25, 45.13, 40.18, 35.25, 30.18, 24.77, 18.61, 10.35,
];
const EXPECTED_BRIGHT_RADII = [25.9, 19.93, 12.36];

describe("dither stand-in", () => {
  it("reproduces the standard 8×8 Bayer matrix", () => {
    STANDARD_BAYER_8.forEach((row, y) => {
      row.forEach((value, x) => {
        expect(bayer8(x, y)).toBe(value);
      });
    });
  });

  it("gives every level four exclusive cells that together cover the tile", () => {
    const seen = new Set<string>();
    Array.from({ length: 16 }, (_, index) => index + 1).forEach((level) => {
      const squares = tilePath(level).match(/M\d \d/g) ?? [];
      expect(squares).toHaveLength(4);
      squares.forEach((square) => {
        expect(seen.has(square)).toBe(false);
        seen.add(square);
      });
    });
    expect(seen.size).toBe(64);
  });

  it("orders the deep and bright rings from the outside in", () => {
    const deep = STANDIN_LAYERS.filter((layer) => layer.ink === "deep").map(
      (layer) => layer.radius,
    );
    const bright = STANDIN_LAYERS.filter((layer) => layer.ink === "bright").map(
      (layer) => layer.radius,
    );
    expect(deep).toEqual(EXPECTED_DEEP_RADII);
    expect(bright).toEqual(EXPECTED_BRIGHT_RADII);
    expect(deep).toHaveLength(STANDIN_DEEP_LEVELS);
    expect(bright).toHaveLength(STANDIN_BRIGHT_LEVELS);
    [...deep, ...bright].forEach((radius, index, radii) => {
      if (index > 0 && index !== STANDIN_DEEP_LEVELS) expect(radius).toBeLessThan(radii[index - 1]);
    });
    expect(ringRadius(1)).toBe(0);
  });

  it("keeps the tiles in dither.css in step with the generator", () => {
    const css = readFileSync(
      resolve(process.cwd(), "src/lib/components/homepage/dither.css"),
      "utf8",
    );
    Array.from({ length: STANDIN_DEEP_LEVELS }, (_, index) => index + 1).forEach((level) => {
      const match = css.match(new RegExp(`--dither-tile-${level}:\\s*(url\\("[^"]+"\\))`));
      expect(match?.[1]).toBe(tileDataUri(level));
    });
  });
});
