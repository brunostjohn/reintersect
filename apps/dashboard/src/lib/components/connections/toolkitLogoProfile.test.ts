import { describe, expect, it } from "vitest";
import { classifyLogoPixels } from "$lib/components/connections/toolkitLogoProfile";

type Pixel = readonly [number, number, number, number];

const TRANSPARENT: Pixel = [0, 0, 0, 0];
const BLACK: Pixel = [24, 24, 24, 255];
const WHITE: Pixel = [255, 255, 255, 255];
const INDIGO: Pixel = [86, 56, 248, 255];

const SIZE = 8;

const buildPixels = (paint: (x: number, y: number) => Pixel) =>
  Uint8ClampedArray.from(
    Array.from({ length: SIZE * SIZE }).flatMap((_, index) => [
      ...paint(index % SIZE, Math.trunc(index / SIZE)),
    ]),
  );

const inside = (x: number, y: number, left: number, top: number, width: number, height: number) =>
  x >= left && x < left + width && y >= top && y < top + height;

describe("classifyLogoPixels", () => {
  it("reads edge-to-edge opaque artwork as a tile", () => {
    const profile = classifyLogoPixels(
      buildPixels(() => BLACK),
      SIZE,
    );

    expect(profile.kind).toBe("tile");
    expect(profile.bounds).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("reads opaque corners as a tile even when coverage is low", () => {
    const corners = buildPixels((x, y) =>
      (x === 0 || x === SIZE - 1) && (y === 0 || y === SIZE - 1) ? BLACK : TRANSPARENT,
    );

    expect(classifyLogoPixels(corners, SIZE).kind).toBe("tile");
  });

  it("reads an achromatic mark as mono and trims it to its ink", () => {
    const profile = classifyLogoPixels(
      buildPixels((x, y) => (inside(x, y, 2, 2, 4, 4) ? BLACK : TRANSPARENT)),
      SIZE,
    );

    expect(profile.kind).toBe("mono");
    expect(profile.bounds).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
  });

  it("keeps two-tone outline artwork as a mark so masking cannot flatten it", () => {
    const profile = classifyLogoPixels(
      buildPixels((x, y) => {
        if (!inside(x, y, 2, 2, 4, 4)) return TRANSPARENT;

        return inside(x, y, 3, 3, 2, 2) ? WHITE : BLACK;
      }),
      SIZE,
    );

    expect(profile.kind).toBe("mark");
  });

  it("reads a saturated mark as mark", () => {
    const profile = classifyLogoPixels(
      buildPixels((x, y) => (inside(x, y, 2, 2, 4, 4) ? INDIGO : TRANSPARENT)),
      SIZE,
    );

    expect(profile.kind).toBe("mark");
  });

  it("keeps the ink aspect of a wide mark", () => {
    const profile = classifyLogoPixels(
      buildPixels((x, y) => (inside(x, y, 0, 3, 8, 2) ? INDIGO : TRANSPARENT)),
      SIZE,
    );

    expect(profile.bounds).toEqual({ x: 0, y: 0.375, width: 1, height: 0.25 });
  });

  it("falls back to untrimmed artwork when nothing is painted", () => {
    const profile = classifyLogoPixels(
      buildPixels(() => TRANSPARENT),
      SIZE,
    );

    expect(profile.kind).toBe("mark");
    expect(profile.bounds).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});
