import type { ImageTransformService } from "./types";
import { Context } from "effect";

export class ImageTransform extends Context.Tag("@reintersect/effect/ImageTransform")<
  ImageTransform,
  ImageTransformService
>() {}

export * from "./types";
