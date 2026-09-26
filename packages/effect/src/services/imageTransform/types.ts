import type { Effect } from "effect";
import type { RgbaSample } from "#emojiColours/index";
import type { ImageTransformError } from "#errors/imageTransform";
import type { ImageVariantFormat, VariantFit } from "#imageVariants/index";

export interface ImageProbe {
  readonly width: number;
  readonly height: number;
  readonly format: string;
  readonly animated: boolean;
  readonly pages: number;
}

export interface RenderVariantOptions {
  readonly source: Uint8Array;
  readonly width: number;
  readonly format: ImageVariantFormat;
  readonly animated: boolean;
  readonly fit: VariantFit;
}

export interface ReadRgbaOptions {
  readonly maxSize: number;
}

export interface RenderedVariant {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly format: ImageVariantFormat;
  readonly byteLength: number;
  readonly contentType: string;
  readonly animated: boolean;
}

export interface RasterizeVectorOptions {
  readonly source: Uint8Array;
  readonly size: number;
}

export interface RasterizedImage {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly contentType: "image/png";
}

export interface ImageTransformService {
  readonly probe: (data: Uint8Array) => Effect.Effect<ImageProbe, ImageTransformError>;
  readonly rasterizeVector: (
    options: RasterizeVectorOptions,
  ) => Effect.Effect<RasterizedImage, ImageTransformError>;
  readonly renderVariant: (
    options: RenderVariantOptions,
  ) => Effect.Effect<RenderedVariant, ImageTransformError>;
  readonly encodeBlurhash: (data: Uint8Array) => Effect.Effect<string, ImageTransformError>;
  readonly readRgba: (
    data: Uint8Array,
    options: ReadRgbaOptions,
  ) => Effect.Effect<RgbaSample, ImageTransformError>;
}
