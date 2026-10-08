import type { EmojiColourMap } from "./schema";

export type PaletteColour = readonly [number, number, number];

export type EmojiColourMaps = Readonly<Record<string, EmojiColourMap>>;

export interface RgbaSample {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export interface SampleColourThiefPixelsOptions {
  readonly pixels: Uint8Array;
  readonly pixelCount: number;
  readonly quality: number;
}
