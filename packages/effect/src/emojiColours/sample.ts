import type { PaletteColour, SampleColourThiefPixelsOptions } from "./types";
import { Array, Option } from "effect";

export const COLOUR_THIEF_QUALITY = 10;

export const COLOUR_THIEF_COLOUR_COUNT = 10;

export const COLOUR_THIEF_MIN_ALPHA = 125;

export const COLOUR_THIEF_WHITE_THRESHOLD = 250;

export const EMOJI_COLOUR_SAMPLE_SIZE = 200;

const RGBA_CHANNELS = 4;

const isNearWhite = ([red, green, blue]: PaletteColour) =>
  red > COLOUR_THIEF_WHITE_THRESHOLD &&
  green > COLOUR_THIEF_WHITE_THRESHOLD &&
  blue > COLOUR_THIEF_WHITE_THRESHOLD;

const isOpaqueEnough = (alpha: number | undefined) =>
  alpha === undefined || alpha >= COLOUR_THIEF_MIN_ALPHA;

export const sampleColourThiefPixels = ({
  pixels,
  pixelCount,
  quality,
}: SampleColourThiefPixelsOptions) =>
  Array.filterMap(
    Array.makeBy(Math.ceil(pixelCount / quality), (step) => step * quality),
    (index) => {
      const offset = index * RGBA_CHANNELS;
      const red = pixels.at(offset);
      const green = pixels.at(offset + 1);
      const blue = pixels.at(offset + 2);
      const alpha = pixels.at(offset + 3);

      if (index >= pixelCount) return Option.none();
      if (red === undefined || green === undefined || blue === undefined) return Option.none();

      return Option.liftPredicate(
        [red, green, blue] as const,
        (colour) => isOpaqueEnough(alpha) && !isNearWhite(colour),
      );
    },
  );
