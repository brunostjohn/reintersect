import type { AppleEmojiFont } from "./types";
import { Resvg } from "@resvg/resvg-js";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { accentFromPixels, emojiAccent } from "./emojiAccent";

const INK_LUMINANCE = 0.0033;

const pixels = (...runs: ReadonlyArray<readonly [number, readonly number[]]>) =>
  Uint8Array.from(
    Array.flatMap(runs, ([count, rgba]) => Array.flatten(Array.replicate(rgba, count))),
  );

const channel = (hex: string, start: number) =>
  Number.parseInt(hex.slice(start, start + 2), 16) / 255;

const linear = (value: number) =>
  value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;

const contrastWithInk = (hex: string) =>
  (0.2126 * linear(channel(hex, 1)) +
    0.7152 * linear(channel(hex, 3)) +
    0.0722 * linear(channel(hex, 5)) +
    0.05) /
  (INK_LUMINANCE + 0.05);

const squarePng = (fill: string) =>
  new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${fill}"/></svg>`,
  )
    .render()
    .asPng();

const fontOf = (images: Record<string, Uint8Array>): AppleEmojiFont => ({
  ppem: 64,
  image: (grapheme) => Option.fromNullable(images[grapheme]),
});

describe("accentFromPixels", () => {
  it("takes the emoji's own colour and keeps it readable on the zinc card", () => {
    const accent = Option.getOrThrow(accentFromPixels(pixels([64, [255, 204, 0, 255]])));

    expect(accent).toBe("#f5d247");
    expect(contrastWithInk(accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("lightens a deep colour until it reads on the card", () => {
    const accent = Option.getOrThrow(accentFromPixels(pixels([64, [30, 27, 120, 255]])));

    expect(contrastWithInk(accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("follows the hue that covers the most of the emoji", () => {
    const accent = Option.getOrThrow(
      accentFromPixels(pixels([48, [16, 185, 129, 255]], [16, [239, 68, 68, 255]])),
    );

    expect(accent).toBe(Option.getOrThrow(accentFromPixels(pixels([64, [16, 185, 129, 255]]))));
  });

  it("has no accent for a grey, transparent or mostly grey emoji", () => {
    expect(accentFromPixels(pixels([64, [160, 160, 160, 255]]))).toEqual(Option.none());
    expect(accentFromPixels(pixels([64, [255, 0, 0, 0]]))).toEqual(Option.none());
    expect(accentFromPixels(pixels([60, [240, 240, 240, 255]], [4, [255, 0, 0, 255]]))).toEqual(
      Option.none(),
    );
  });
});

describe("emojiAccent", () => {
  it("reads the colour from the emoji bitmap the card draws", () => {
    const font = fontOf({ "🌱": squarePng("#22c55e") });

    const accent = Option.getOrThrow(emojiAccent(font, "🌱"));

    expect(accent).toMatch(/^#[0-9a-f]{6}$/u);
    expect(channel(accent, 3)).toBeGreaterThan(channel(accent, 1));
    expect(contrastWithInk(accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("has no accent when the font has no bitmap for the emoji", () => {
    expect(emojiAccent(fontOf({}), "🛸")).toEqual(Option.none());
  });
});
