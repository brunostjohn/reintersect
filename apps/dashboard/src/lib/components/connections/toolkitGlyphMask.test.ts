import { describe, expect, it } from "vitest";
import { extractGlyphPixels } from "$lib/components/connections/toolkitGlyphMask";

type Pixel = readonly [number, number, number, number];

const TRANSPARENT: Pixel = [0, 0, 0, 0];
const BLACK: Pixel = [0, 0, 0, 255];
const WHITE: Pixel = [255, 255, 255, 255];
const YELLOW: Pixel = [255, 224, 27, 255];
const INK: Pixel = [36, 28, 21, 255];

const SIZE = 8;

const buildPixels = (paint: (x: number, y: number) => Pixel) =>
  Uint8ClampedArray.from(
    Array.from({ length: SIZE * SIZE }).flatMap((_, index) => [
      ...paint(index % SIZE, Math.trunc(index / SIZE)),
    ]),
  );

const inside = (x: number, y: number, left: number, top: number, width: number, height: number) =>
  x >= left && x < left + width && y >= top && y < top + height;

const alphaAt = (pixels: Uint8ClampedArray, x: number, y: number) =>
  pixels[(y * SIZE + x) * 4 + 3] ?? 0;

describe("extractGlyphPixels", () => {
  it("keeps the light glyph of a dark tile and drops its background", () => {
    const glyph = extractGlyphPixels(
      buildPixels((x, y) => (inside(x, y, 2, 2, 4, 4) ? WHITE : BLACK)),
      SIZE,
    );

    expect(glyph).toBeDefined();
    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 3, 3)).toBe(255);
    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 0, 0)).toBe(0);
    expect(glyph?.bounds).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it("keeps the dark glyph of a saturated tile", () => {
    const glyph = extractGlyphPixels(
      buildPixels((x, y) => (inside(x, y, 1, 3, 6, 2) ? INK : YELLOW)),
      SIZE,
    );

    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 4, 3)).toBe(255);
    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 4, 0)).toBe(0);
    expect(glyph?.bounds).toEqual({ x: 0.125, y: 0.375, width: 0.75, height: 0.25 });
  });

  it("ignores the transparent corners of a vendor-rounded tile", () => {
    const glyph = extractGlyphPixels(
      buildPixels((x, y) => {
        const corner = (x === 0 || x === SIZE - 1) && (y === 0 || y === SIZE - 1);

        if (corner) return TRANSPARENT;

        return inside(x, y, 3, 3, 2, 2) ? WHITE : BLACK;
      }),
      SIZE,
    );

    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 0, 0)).toBe(0);
    expect(glyph?.bounds).toEqual({ x: 0.375, y: 0.375, width: 0.25, height: 0.25 });
  });

  it("drops a gradient background well below the glyph", () => {
    const glyph = extractGlyphPixels(
      buildPixels((x, y) => {
        if (inside(x, y, 3, 3, 2, 2)) return WHITE;

        return [113 + y * 4, 47 + y * 2, 165 + y * 3, 255];
      }),
      SIZE,
    );

    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 3, 3)).toBe(255);
    expect(alphaAt(glyph?.pixels ?? new Uint8ClampedArray(), 0, SIZE - 1)).toBe(0);
  });

  it("returns nothing for a tile with no glyph", () => {
    expect(
      extractGlyphPixels(
        buildPixels(() => YELLOW),
        SIZE,
      ),
    ).toBeUndefined();
  });

  it("returns nothing when no opaque frame proves a background", () => {
    expect(
      extractGlyphPixels(
        buildPixels(() => TRANSPARENT),
        SIZE,
      ),
    ).toBeUndefined();
  });
});
