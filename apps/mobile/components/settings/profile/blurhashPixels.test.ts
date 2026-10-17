/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { bannerAccentFromPixels } from "@reintersect/effect/schema";
import { blurhashPixels } from "./blurhashPixels";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/memberProfileTint"),
);

const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~";

const encode83 = (value: number, length: number) =>
  Array.from(
    { length },
    (_, index) => ALPHABET[Math.floor(value / 83 ** (length - 1 - index)) % 83],
  ).join("");

const solidHash = (rgb: number) => `00${encode83(rgb, 4)}`;

const pixelsOf = (rgba: ReadonlyArray<number>) =>
  Array.from({ length: rgba.length / 4 }, (_, index) => rgba.slice(index * 4, index * 4 + 4));

describe("blurhashPixels", () => {
  it("paints a single-component hash as its average colour everywhere", () => {
    const rgba = blurhashPixels({ hash: solidHash(0xff_00_00), width: 4, height: 2 });

    expect(rgba).toHaveLength(4 * 2 * 4);
    expect(new Set(pixelsOf(rgba).map((pixel) => pixel.join(",")))).toEqual(
      new Set(["255,0,0,255"]),
    );
  });

  it("keeps mid-tone colours within a step of the original", () => {
    const [r, g, b] = blurhashPixels({ hash: solidHash(0x33_66_cc), width: 1, height: 1 });

    expect(Math.abs(r - 0x33)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - 0x66)).toBeLessThanOrEqual(1);
    expect(Math.abs(b - 0xcc)).toBeLessThanOrEqual(1);
  });

  it("gives nothing for a hash whose length doesn't match its components", () => {
    expect(blurhashPixels({ hash: "LEHV6nWB2yk8pyo0", width: 4, height: 4 })).toEqual([]);
  });

  it("decodes a real multi-component hash into opaque pixels", () => {
    const rgba = blurhashPixels({ hash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj", width: 8, height: 4 });

    expect(rgba).toHaveLength(8 * 4 * 4);
    expect(rgba.every((channel) => channel >= 0 && channel <= 255)).toBe(true);
    expect(pixelsOf(rgba).every((pixel) => pixel[3] === 255)).toBe(true);
  });
});

describe("banner accent from a blurhash", () => {
  it("lands on the banner's dominant colour", () => {
    expect(
      bannerAccentFromPixels(
        blurhashPixels({ hash: solidHash(0x00_ff_00), width: 40, height: 16 }),
      ),
    ).toBe("#00ff00");
  });
});
