import {
  COLOUR_THIEF_COLOUR_COUNT,
  COLOUR_THIEF_QUALITY,
  EMOJI_COLOUR_SAMPLE_SIZE,
  emojiColourMapFromPalette,
  sampleColourThiefPixels,
} from "@reintersect/effect/emojiColours";
import { ImageTransform } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { quantizePalette } from "./emojiColourQuantize";

export const deriveEmojiColourMap = Effect.fn("emojiColours.derive")(function* (
  source: Uint8Array,
) {
  const images = yield* ImageTransform;

  const { pixels, width, height } = yield* images.readRgba(source, {
    maxSize: EMOJI_COLOUR_SAMPLE_SIZE,
  });
  const sampled = sampleColourThiefPixels({
    pixels,
    pixelCount: width * height,
    quality: COLOUR_THIEF_QUALITY,
  });

  return Option.map(quantizePalette(sampled, COLOUR_THIEF_COLOUR_COUNT), emojiColourMapFromPalette);
});
