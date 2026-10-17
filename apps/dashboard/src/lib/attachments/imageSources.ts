import type { ImageVariantFormat } from "@reintersect/effect/imageVariants";
import type { ImageColumn } from "@reintersect/tiptap-svelte";
import {
  AVATAR_IMAGE_WIDTHS,
  BANNER_IMAGE_WIDTHS,
  EMOJI_IMAGE_WIDTHS,
  entityVariantKey,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { Array, Option } from "effect";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import { getRedirectUrl, wrapApollo } from "$lib/utils";

interface AssetVariantUrlOptions {
  readonly base: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}

interface VariantSrcsetOptions {
  readonly base: string;
  readonly format: ImageVariantFormat;
  readonly widths: readonly number[];
}

interface AvatarSrcsetOptions {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
}

interface EmojiSrcsetOptions {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
}

interface WebpLadderSrcsetOptions {
  readonly image: string | null | undefined;
  readonly imageTransformedAt: number | Date | null | undefined;
  readonly widths: readonly number[];
}

interface BannerPictureSourcesOptions {
  readonly image: string | null | undefined;
}

interface AuthenticatedBannerPictureSourcesOptions extends BannerPictureSourcesOptions {
  readonly route: "banner" | "member-banner";
}

export const BANNER_SIZES =
  "(max-width: 639px) calc(100vw - 32px), (max-width: 1023px) calc(100vw - 48px), (max-width: 1567px) calc(100vw - 352px), 1216px";

export const DM_IMAGE_COLUMN: ImageColumn = [{ maxViewport: 1023, inset: 88 }];

export const DM_CONTINUATION_IMAGE_COLUMN: ImageColumn = [{ maxViewport: 1023, inset: 80 }];

const BANNER_SOURCE_FORMATS: readonly ImageVariantFormat[] = ["avif", "webp"];

const BANNER_FALLBACK_FORMAT = "webp";

const BANNER_FALLBACK_WIDTH = 2048;

const APOLLO_CDN_PREFIXES = [`${APOLLO_IMAGE_ORIGIN}/`];

const LOCAL_IMAGE_SOURCE = /^(?:blob:|data:image\/)/iu;

const DIRECT_BANNER_SOURCE = /^(?:https?:|blob:|data:image\/)/iu;

export const buildAssetVariantUrl = ({ base, width, format }: AssetVariantUrlOptions) => {
  const url = new URL(base);
  url.searchParams.set("w", String(width));
  url.searchParams.set("f", format);
  return url.toString();
};

const variantSrcset = ({ base, format, widths }: VariantSrcsetOptions) =>
  Array.join(
    // i18n-ignore: srcset descriptor
    Array.map(widths, (width) => `${buildAssetVariantUrl({ base, width, format })} ${width}w`),
    ", ",
  );

const webpVariantCandidate = (originalKey: string, width: number) =>
  Option.map(
    Option.fromNullable(wrapApollo(entityVariantKey({ originalKey, width, format: "webp" }))),
    // i18n-ignore: srcset descriptor
    (url) => `${url} ${width}w`,
  );

const buildWebpLadderSrcset = ({ image, imageTransformedAt, widths }: WebpLadderSrcsetOptions) => {
  if (!image || imageTransformedAt == null || LOCAL_IMAGE_SOURCE.test(image)) return undefined;

  return Option.getOrUndefined(
    Option.map(stripKnownCdnPrefixes(image, APOLLO_CDN_PREFIXES), (originalKey) =>
      Array.join(
        Array.filterMap(widths, (width) => webpVariantCandidate(originalKey, width)),
        ", ",
      ),
    ),
  );
};

export const buildAvatarSrcset = ({ image, imageTransformedAt }: AvatarSrcsetOptions) =>
  buildWebpLadderSrcset({ image, imageTransformedAt, widths: AVATAR_IMAGE_WIDTHS });

export const buildEmojiSrcset = ({ image, imageTransformedAt }: EmojiSrcsetOptions) =>
  buildWebpLadderSrcset({ image, imageTransformedAt, widths: EMOJI_IMAGE_WIDTHS });

const buildAuthenticatedBannerPictureSources = ({
  image,
  route,
}: AuthenticatedBannerPictureSourcesOptions) => {
  const base =
    image && !DIRECT_BANNER_SOURCE.test(image) ? getRedirectUrl(route, image) : undefined;

  if (!base) return undefined;

  return {
    sources: Array.map(BANNER_SOURCE_FORMATS, (format) => ({
      type: `image/${format}`,
      srcset: variantSrcset({ base, format, widths: BANNER_IMAGE_WIDTHS }),
    })),
    src: buildAssetVariantUrl({
      base,
      width: BANNER_FALLBACK_WIDTH,
      format: BANNER_FALLBACK_FORMAT,
    }),
    srcset: variantSrcset({ base, format: BANNER_FALLBACK_FORMAT, widths: BANNER_IMAGE_WIDTHS }),
    sizes: BANNER_SIZES,
  };
};

export const buildBannerPictureSources = ({ image }: BannerPictureSourcesOptions) =>
  buildAuthenticatedBannerPictureSources({ image, route: "banner" });

export const buildMemberBannerPictureSources = ({ image }: BannerPictureSourcesOptions) =>
  buildAuthenticatedBannerPictureSources({ image, route: "member-banner" });
