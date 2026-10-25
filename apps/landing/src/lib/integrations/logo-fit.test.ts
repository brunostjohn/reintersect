import { describe, expect, it } from "vitest";
import { fillStyle, logoFitOf } from "./logo-fit";

const SIZE = 10;

const PROBE_SIZE = 64;

const BLACK = [0, 0, 0] as const;

const WHITE = [255, 255, 255] as const;

type Rgb = readonly [number, number, number];

const paint = (colour: (x: number, y: number) => Rgb | null, size = SIZE): Uint8ClampedArray =>
  Uint8ClampedArray.from({ length: size * size * 4 }, (_, offset) => {
    const index = Math.trunc(offset / 4);
    const rgb = colour(index % size, Math.trunc(index / size));
    if (rgb === null) return 0;

    return offset % 4 === 3 ? 255 : (rgb[offset % 4] ?? 0);
  });

const solid =
  (opaque: (x: number, y: number) => boolean, rgb: Rgb = BLACK) =>
  (x: number, y: number) =>
    opaque(x, y) ? rgb : null;

const within = (from: number, to: number) => (x: number, y: number) =>
  x >= from && x <= to && y >= from && y <= to;

const roundedTile = (margin: number, radius: number) => {
  const low = margin + radius;
  const high = PROBE_SIZE - 1 - margin - radius;
  const clamp = (value: number) => Math.min(Math.max(value, low), high);

  return (x: number, y: number) =>
    x >= margin &&
    y >= margin &&
    x <= PROBE_SIZE - 1 - margin &&
    y <= PROBE_SIZE - 1 - margin &&
    (x - clamp(x)) ** 2 + (y - clamp(y)) ** 2 <= radius ** 2;
};

describe("logoFitOf", () => {
  it("fills the tile when the artwork is an opaque square", () => {
    expect(logoFitOf(paint(solid(() => true)), SIZE)).toEqual({
      kind: "fill",
      bounds: { x: 0, y: 0, width: 1, height: 1 },
      tile: "dark",
      matte: false,
    });
  });

  it("crops to a rounded tile drawn with its own margin", () => {
    const fit = logoFitOf(paint(solid(roundedTile(6, 10)), PROBE_SIZE), PROBE_SIZE);

    expect(fit.kind).toBe("fill");
    expect(fit.kind === "fill" && fit.bounds.x).toBeCloseTo(6 / PROBE_SIZE, 6);
  });

  it("reads a light tile as light and a dark one as dark", () => {
    const tile = roundedTile(0, 14);
    const light = logoFitOf(paint(solid(tile, WHITE), PROBE_SIZE), PROBE_SIZE);
    const dark = logoFitOf(paint(solid(tile, BLACK), PROBE_SIZE), PROBE_SIZE);

    expect(light.kind === "fill" && light.tile).toBe("light");
    expect(dark.kind === "fill" && dark.tile).toBe("dark");
  });

  it("mattes a tile whose mark is cut out of it", () => {
    const tile = roundedTile(0, 14);
    const cutOut = within(24, 40);
    const fit = logoFitOf(
      paint(
        solid((x, y) => tile(x, y) && !cutOut(x, y)),
        PROBE_SIZE,
      ),
      PROBE_SIZE,
    );

    expect(fit).toMatchObject({ kind: "fill", matte: true });
  });

  it("insets an outline, whose cut-out is most of its area", () => {
    const outer = within(0, 63);
    const inner = within(4, 59);
    const fit = logoFitOf(
      paint(
        solid((x, y) => outer(x, y) && !inner(x, y)),
        PROBE_SIZE,
      ),
      PROBE_SIZE,
    );

    expect(fit).toEqual({ kind: "inset", plate: "light" });
  });

  it("insets a lopsided shape that only roughly fills its bounds", () => {
    const skewed = (x: number, y: number) => y >= Math.max(0, 24 - x) && y <= Math.min(63, 87 - x);

    expect(logoFitOf(paint(solid(skewed), PROBE_SIZE), PROBE_SIZE).kind).toBe("inset");
  });

  it("insets a mark whose ink leaves its bounds mostly clear", () => {
    expect(logoFitOf(paint(solid((x, y) => x === y || x + y === SIZE - 1)), SIZE)).toEqual({
      kind: "inset",
      plate: "light",
    });
  });

  it("puts a white mark on the dark plate", () => {
    expect(logoFitOf(paint(solid((x, y) => x === y, WHITE)), SIZE)).toEqual({
      kind: "inset",
      plate: "dark",
    });
  });

  it("insets a disc, whose best fit is a circle rather than a tile", () => {
    const centre = (PROBE_SIZE - 1) / 2;
    const disc = (x: number, y: number) =>
      (x - centre) ** 2 + (y - centre) ** 2 <= (PROBE_SIZE / 2) ** 2;

    expect(logoFitOf(paint(solid(disc), PROBE_SIZE), PROBE_SIZE)).toEqual({
      kind: "inset",
      plate: "light",
    });
  });

  it("insets a small opaque square instead of blowing it up", () => {
    expect(logoFitOf(paint(solid(within(3, 5))), SIZE)).toEqual({ kind: "inset", plate: "light" });
  });

  it("insets an empty image", () => {
    expect(
      logoFitOf(
        paint(() => null),
        SIZE,
      ),
    ).toEqual({ kind: "inset", plate: "light" });
  });
});

describe("fillStyle", () => {
  it("scales the tile's bounds to the plate with a slight overscan", () => {
    expect(fillStyle({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 })).toBe(
      "left:-15.000%;top:-15.000%;width:130.000%;height:130.000%",
    );
  });
});
