import type { RecapImageSource, RecapImages } from "./types";
import {
  AVATAR_IMAGE_WIDTHS,
  EMOJI_IMAGE_WIDTHS,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { Array, Option } from "effect";

const ABSOLUTE_URL = /^https?:\/\//i;

const absoluteOnly = (image: string | null | undefined) =>
  image && ABSOLUTE_URL.test(image) ? image : null;

export const PLAIN_RECAP_IMAGES: RecapImages = {
  src: absoluteOnly,
  avatarSrcset: () => undefined,
  emojiSrcset: () => undefined,
};

export const apolloRecapImages = (origin: string): RecapImages => {
  const prefix = `${origin.replace(/\/$/, "")}/`;

  const src = (image: string | null | undefined) => {
    if (!image) return null;
    if (ABSOLUTE_URL.test(image)) return image;

    return `${prefix}${image}`;
  };

  const ladder =
    (widths: readonly number[]) =>
    ({ image, imageTransformedAt }: RecapImageSource) => {
      if (!image || imageTransformedAt == null) return undefined;

      return Option.getOrUndefined(
        Option.map(stripKnownCdnPrefixes(image, [prefix]), (originalKey) =>
          Array.join(
            Array.map(
              widths,
              (width) =>
                // i18n-ignore: srcset descriptor
                `${prefix}${entityVariantKey({ originalKey, width, format: "webp" })} ${width}w`,
            ),
            ", ",
          ),
        ),
      );
    };

  return {
    src,
    avatarSrcset: ladder(AVATAR_IMAGE_WIDTHS),
    emojiSrcset: ladder(EMOJI_IMAGE_WIDTHS),
  };
};
