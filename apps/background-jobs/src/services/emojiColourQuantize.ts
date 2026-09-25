/// <reference path="../quantize.d.ts" />
import type { PaletteColour } from "@reintersect/effect/emojiColours";
import quantize from "@lokesh.dhakar/quantize";
import { Array, Option, pipe } from "effect";

export const quantizePalette = (pixels: ReadonlyArray<PaletteColour>, colourCount: number) =>
  pipe(
    Option.fromNullable(quantize(pixels, colourCount) || undefined),
    Option.map((colourMap) =>
      Array.map(colourMap.palette(), ([red, green, blue]): PaletteColour => [red, green, blue]),
    ),
    Option.filter(Array.isNonEmptyReadonlyArray),
  );
