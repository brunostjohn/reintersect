import type { RgbaSample } from "@reintersect/effect/emojiColours";
import type { ReadRgbaOptions } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import {
  EMOJI_COLOUR_SAMPLE_SIZE,
  emojiColourMapFromPalette,
} from "@reintersect/effect/emojiColours";
import { ImageTransform } from "@reintersect/effect/services";
import { Array, Effect, Option, Ref } from "effect";
import { deriveEmojiColourMap } from "./emojiColours";

const RED = [200, 30, 58] as const;
const BLUE = [30, 58, 200] as const;
const WHITE = [255, 255, 255] as const;

const HEX_PATTERN = /^#[0-9a-f]{6}$/;
const UNREACTED_HEX_PATTERN = /^#[0-9a-f]{6}a0$/;

const SIDE = 4;

const rgbaSample = (pixelAt: (row: number) => ReadonlyArray<number>): RgbaSample => ({
  pixels: Uint8Array.from(
    Array.flatten(Array.makeBy(SIDE * SIDE, (index) => pixelAt(Math.floor(index / SIDE)))),
  ),
  width: SIDE,
  height: SIDE,
});

const deriveFrom = Effect.fn("emojiColours.test.deriveFrom")(function* (sample: RgbaSample) {
  const requests = yield* Ref.make<ReadonlyArray<ReadRgbaOptions>>([]);

  const derived = yield* deriveEmojiColourMap(new Uint8Array([1, 2, 3])).pipe(
    Effect.provideService(ImageTransform, {
      probe: () => Effect.die("unused"),
      renderVariant: () => Effect.die("unused"),
      encodeBlurhash: () => Effect.die("unused"),
      rasterizeVector: () => Effect.die("unused"),
      readRgba: (_, options) => Ref.update(requests, Array.append(options)).pipe(Effect.as(sample)),
    }),
  );

  return { derived, requests: yield* Ref.get(requests) };
});

describe("deriveEmojiColourMap", () => {
  it.effect("derives a colour map from the opaque pixels of a two-colour image", () =>
    Effect.gen(function* () {
      const { derived, requests } = yield* deriveFrom(
        rgbaSample((row) => [...(row < SIDE / 2 ? RED : BLUE), 255]),
      );

      const colourMap = Option.getOrThrow(derived);

      expect(requests).toEqual([{ maxSize: EMOJI_COLOUR_SAMPLE_SIZE }]);
      expect(colourMap).toStrictEqual(emojiColourMapFromPalette([RED, BLUE]));
      expect(Array.every(colourMap.backgroundStyle, (hex) => HEX_PATTERN.test(hex))).toBe(true);
      expect(Array.every(colourMap.borderStyleReacted, (hex) => HEX_PATTERN.test(hex))).toBe(true);
      expect(colourMap.textStyle).toMatch(HEX_PATTERN);
      expect(colourMap.borderStyleUnreacted).toEqual(["#c81e3aa0", "#1e3ac8a0"]);
      expect(
        Array.every(colourMap.borderStyleUnreacted, (hex) => UNREACTED_HEX_PATTERN.test(hex)),
      ).toBe(true);
    }),
  );

  it.effect("finds no colours in an all-white image", () =>
    Effect.gen(function* () {
      const { derived } = yield* deriveFrom(rgbaSample(() => [...WHITE, 255]));

      expect(derived).toStrictEqual(Option.none());
    }),
  );

  it.effect("finds no colours in a fully transparent image", () =>
    Effect.gen(function* () {
      const { derived } = yield* deriveFrom(rgbaSample(() => [...RED, 0]));

      expect(derived).toStrictEqual(Option.none());
    }),
  );
});
