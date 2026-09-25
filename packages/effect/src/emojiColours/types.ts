export type PaletteColour = readonly [number, number, number];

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
