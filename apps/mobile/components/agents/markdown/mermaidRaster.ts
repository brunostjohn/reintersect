import type { ImageRef } from "expo-image";
import type { MermaidScheme } from "./mermaidDocument";
import type { MermaidRaster } from "./types";
import { Effect, Schema } from "effect";
import { Image } from "expo-image";
import { rememberMermaidRaster } from "./mermaidCache";

class MermaidRasterError extends Schema.TaggedError<MermaidRasterError>()(
  "MermaidRasterError",
  {},
) {}

export interface MermaidRasterSource {
  readonly code: string;
  readonly scheme: MermaidScheme;
  readonly png: string;
  readonly width: number;
  readonly height: number;
}

const pixelsOf = (image: ImageRef) =>
  Math.round(image.width * image.scale) * Math.round(image.height * image.scale);

const storeMermaidRaster = ({ code, scheme, png, width, height }: MermaidRasterSource) =>
  Effect.tryPromise({
    try: () => Image.loadAsync(png),
    catch: () => new MermaidRasterError(),
  }).pipe(
    Effect.map((image) => ({ image, width, height, pixels: pixelsOf(image) })),
    Effect.tap((raster) => Effect.sync(() => rememberMermaidRaster({ code, scheme, raster }))),
    Effect.withSpan("mermaid.raster"),
  );

export const captureMermaidRaster = (
  source: MermaidRasterSource,
  onStored: (raster: MermaidRaster) => void,
) => {
  Effect.runFork(
    storeMermaidRaster(source).pipe(
      Effect.tap((raster) => Effect.sync(() => onStored(raster))),
      Effect.catchTag("MermaidRasterError", () => Effect.void),
    ),
  );
};
