import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { colourLuminance, emojiColourMapFromPalette, rgbHex } from "./derive";

const oracleColorLuminance = (hex: string, lum: number) => {
  hex = String(hex).replace(/[^0-9a-f]/gi, "");
  if (hex.length < 6) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  lum = lum || 0;

  let rgb = "#";

  let c: number | string;
  let i: number;
  for (i = 0; i < 3; i++) {
    c = parseInt(hex.substr(i * 2, 2), 16);
    c = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16);
    rgb += ("00" + c).substr(c.length);
  }

  return rgb;
};

const oracleMap = (paletteArray: [number, number, number][]) => {
  const hex = (r: number, g: number, b: number) =>
    `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  return {
    backgroundStyle: paletteArray
      ?.slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => oracleColorLuminance(c, -0.2))
      .sort(),
    textStyle: oracleColorLuminance(
      paletteArray
        .map(([r, g, b]) => hex(r, g, b))
        .slice()
        .sort()?.[Math.round((paletteArray.length / 4) * 3)] ?? "#000000",
      0.9,
    ),
    borderStyleReacted: paletteArray
      .slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => oracleColorLuminance(c, -0.2)),
    borderStyleUnreacted: paletteArray
      .slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => `${c}a0`),
  };
};

const seededChannel = (seed: number) => Math.abs(Math.imul(seed + 1, 2_654_435_761)) % 256;

const seededPalette = (seed: number, length: number) =>
  Array.makeBy(length, (index): [number, number, number] => [
    seededChannel(seed * 97 + index * 3),
    seededChannel(seed * 97 + index * 3 + 1),
    seededChannel(seed * 97 + index * 3 + 2),
  ]);

const SEEDED_PALETTES = Array.flatMap(Array.range(1, 5), (seed) =>
  Array.map(Array.range(1, 10), (length) => seededPalette(seed, length)),
);

const EDGE_PALETTES: [number, number, number][][] = [
  [[0, 0, 0]],
  Array.makeBy(10, (): [number, number, number] => [0, 0, 0]),
  Array.makeBy(10, (): [number, number, number] => [255, 255, 255]),
  [[128, 64, 32]],
  [
    [255, 0, 0],
    [255, 0, 0],
    [255, 0, 0],
  ],
  [
    [15, 15, 15],
    [1, 2, 3],
  ],
];

const HEART_PALETTE: [number, number, number][] = [
  [226, 36, 52],
  [140, 20, 32],
  [244, 128, 140],
  [196, 28, 44],
  [252, 188, 196],
  [92, 12, 20],
  [236, 84, 100],
  [172, 60, 68],
  [228, 164, 172],
];

const THUMBS_UP_PALETTE: [number, number, number][] = [
  [252, 196, 60],
  [212, 140, 20],
  [124, 76, 12],
  [244, 172, 36],
  [252, 228, 140],
  [180, 108, 28],
  [60, 36, 4],
  [236, 204, 108],
  [156, 100, 44],
  [228, 156, 68],
];

describe("emojiColourMapFromPalette", () => {
  it.each(Array.map(SEEDED_PALETTES, (palette) => ({ palette })))(
    "matches the build script for seeded palette %#",
    ({ palette }) => {
      expect(emojiColourMapFromPalette(palette)).toStrictEqual(oracleMap(palette));
    },
  );

  it.each(Array.map(EDGE_PALETTES, (palette) => ({ palette })))(
    "matches the build script for edge palette %#",
    ({ palette }) => {
      expect(emojiColourMapFromPalette(palette)).toStrictEqual(oracleMap(palette));
    },
  );

  it.each([
    ["heart", HEART_PALETTE],
    ["thumbs up", THUMBS_UP_PALETTE],
  ])("matches the build script for the %s palette", (_, palette) => {
    expect(emojiColourMapFromPalette(palette)).toStrictEqual(oracleMap(palette));
  });

  it("falls back to black text for an empty palette", () => {
    expect(emojiColourMapFromPalette([])).toStrictEqual(oracleMap([]));
  });
});

describe("colourLuminance", () => {
  it("darkens a six-digit hex", () => {
    expect(colourLuminance("#123456", -0.2)).toBe(oracleColorLuminance("#123456", -0.2));
    expect(colourLuminance("#123456", -0.2)).toBe("#0e2a45");
  });

  it("expands a three-digit hex", () => {
    expect(colourLuminance("abc", 0.9)).toBe(oracleColorLuminance("abc", 0.9));
    expect(colourLuminance("abc", 0.9)).toBe(colourLuminance("#aabbcc", 0.9));
  });

  it("clamps each channel at ff", () => {
    expect(colourLuminance("#ffffff", 0.9)).toBe("#ffffff");
  });

  it("treats a NaN factor as zero", () => {
    expect(colourLuminance("#123456", Number.NaN)).toBe("#123456");
  });

  it.each(["#12", "#1234", "#abcdef12"])(
    "matches the build script for the odd-length hex %j",
    (hex) => {
      expect(colourLuminance(hex, 0.5)).toBe(oracleColorLuminance(hex, 0.5));
    },
  );
});

describe("rgbHex", () => {
  it("pads every channel to two digits", () => {
    expect(rgbHex([0, 10, 255])).toBe("#000aff");
  });
});
