import type { ImageAttrs } from "#isomorphic/blockUi/index.ts";
import { Number, Option } from "effect";

export interface ImageBox {
  readonly ratio: number | undefined;
  readonly fit: "cover" | "contain";
  readonly minHeight: number;
}

export interface NaturalSize {
  readonly width: number;
  readonly height: number;
}

export interface ImageBoxOptions {
  readonly aspect: ImageAttrs["aspect"];
  readonly size: ImageAttrs["size"];
  readonly natural?: NaturalSize | undefined;
}

export const IMAGE_RATIO_MIN = 0.5;

export const IMAGE_RATIO_MAX = 3;

export const IMAGE_MIN_HEIGHT_PX = 48;

const FIXED_RATIOS = {
  "1:1": 1,
  "4:3": 4 / 3,
  "16:9": 16 / 9,
} as const satisfies { readonly [Aspect in Exclude<ImageAttrs["aspect"], "auto">]: number };

const naturalRatio = (natural: NaturalSize | undefined) =>
  Option.getOrUndefined(
    Option.map(
      Option.filter(Option.fromNullable(natural), ({ width, height }) => width > 0 && height > 0),
      ({ width, height }) =>
        Number.clamp(width / height, { minimum: IMAGE_RATIO_MIN, maximum: IMAGE_RATIO_MAX }),
    ),
  );

const ratioOf = ({ aspect, size, natural }: ImageBoxOptions) => {
  if (size === "thumb") return 1;
  if (aspect === "auto") return naturalRatio(natural);

  return FIXED_RATIOS[aspect];
};

export const imageBox = (options: ImageBoxOptions): ImageBox => ({
  ratio: ratioOf(options),
  fit: "cover",
  minHeight: IMAGE_MIN_HEIGHT_PX,
});
