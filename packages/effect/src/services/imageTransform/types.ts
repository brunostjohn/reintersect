import type { Effect } from "effect";
import type { ImageTransformError } from "#errors/imageTransform";
import type { ImageVariantFormat } from "#imageVariants/index";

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

export interface ImageTransformService {
  readonly probe: (data: Uint8Array) => Effect.Effect<ImageProbe, ImageTransformError>;
  readonly renderVariant: (
    options: RenderVariantOptions,
  ) => Effect.Effect<RenderedVariant, ImageTransformError>;
  readonly encodeBlurhash: (data: Uint8Array) => Effect.Effect<string, ImageTransformError>;
}
