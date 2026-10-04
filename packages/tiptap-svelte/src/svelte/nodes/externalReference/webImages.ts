import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import {
  type FAVICON_IMAGE_WIDTHS,
  type ImageVariantFormat,
  LINK_IMAGE_WIDTHS,
} from "@reintersect/effect/imageVariants";
import { Array, pipe } from "effect";
import { API_URL } from "#svelte/nodes/utils.ts";

type LinkImageFormat = Exclude<ImageVariantFormat, "jpeg">;

export type ReferenceImageLayout = "hero" | "cover" | "thumb";

export type FaviconSize = (typeof FAVICON_IMAGE_WIDTHS)[number];

export interface LinkImageUrlOptions {
  readonly webPageId: string;
  readonly imageKey: string;
  readonly width: number;
  readonly format: LinkImageFormat;
}

export interface FaviconSrcOptions {
  readonly faviconId: string;
  readonly iconKey: string;
  readonly size: FaviconSize;
}

export interface ReferenceImageDimensions {
  readonly width: number | null;
  readonly height: number | null;
}

export interface ReferenceImage {
  readonly key: string;
  readonly width: number;
  readonly height: number;
}

export interface ReferenceImageUrls {
  readonly linkImage: (options: LinkImageUrlOptions) => string;
  readonly favicon?: (options: FaviconSrcOptions) => string;
}

export interface ReferenceImageSourcesOptions {
  readonly webPageId: string;
  readonly image: ReferenceImage;
  readonly layout: ReferenceImageLayout;
  readonly linkImage: ReferenceImageUrls["linkImage"];
}

export interface ReferenceImagePictureSource {
  readonly type: "image/avif" | "image/webp";
  readonly srcset: string;
}

export interface ReferenceImageSources {
  readonly sources: readonly ReferenceImagePictureSource[];
  readonly src: string;
  readonly srcset: string;
  readonly sizes: string;
  readonly width: number;
  readonly height: number;
}

const HERO_MIN_WIDTH = 800;

const HERO_MIN_ASPECT = 1.6;

const LINK_IMAGE_SRC_WIDTH = 768;

const LINK_IMAGE_MAX_WIDTH = Array.lastNonEmpty(LINK_IMAGE_WIDTHS);

const REFERENCE_IMAGE_SIZES = {
  hero: "(max-width: 639px) calc(100vw - 32px), 440px",
  cover: "(max-width: 639px) calc(100vw - 32px), 336px",
  thumb: "192px",
} as const satisfies Record<ReferenceImageLayout, string>;

const PICTURE_SOURCE_TYPES = {
  avif: "image/avif",
  webp: "image/webp",
} as const satisfies Record<LinkImageFormat, ReferenceImagePictureSource["type"]>;

const LINK_IMAGE_FORMATS: readonly LinkImageFormat[] = ["avif", "webp"];

export const linkImageUrl = ({ webPageId, imageKey, width, format }: LinkImageUrlOptions) =>
  `${API_URL}/link/image/${encodeURIComponent(webPageId)}/${encodeURIComponent(imageKey)}?w=${width}&f=${format}`;

export const faviconSrc = ({ faviconId, iconKey, size }: FaviconSrcOptions) =>
  `${API_URL}/link/favicon/${encodeURIComponent(faviconId)}/${encodeURIComponent(iconKey)}?w=${size}&f=webp`;

export const faviconSrcset = (
  options: Omit<FaviconSrcOptions, "size">,
  favicon: NonNullable<ReferenceImageUrls["favicon"]> = faviconSrc,
) =>
  // i18n-ignore: srcset descriptor
  `${favicon({ ...options, size: 32 })} 1x, ${favicon({ ...options, size: 64 })} 2x`;

export const referenceImageLayout = ({ width, height }: ReferenceImageDimensions) =>
  width !== null && height !== null && width >= HERO_MIN_WIDTH && width / height > HERO_MIN_ASPECT
    ? "hero"
    : "thumb";

const linkImageWidths = (sourceWidth: number) =>
  pipe(
    LINK_IMAGE_WIDTHS,
    Array.filter((rung) => rung <= sourceWidth),
    Array.append(Math.min(sourceWidth, LINK_IMAGE_MAX_WIDTH)),
    Array.dedupe,
  );

export const referenceImageSources = ({
  webPageId,
  image,
  layout,
  linkImage,
}: ReferenceImageSourcesOptions) => {
  const widths = linkImageWidths(image.width);

  const srcsetFor = (format: LinkImageFormat) =>
    pipe(
      widths,
      Array.map(
        // i18n-ignore: srcset descriptor
        (width) => `${linkImage({ webPageId, imageKey: image.key, width, format })} ${width}w`,
      ),
      Array.join(", "),
    );

  return {
    sources: Array.map(LINK_IMAGE_FORMATS, (format) => ({
      type: PICTURE_SOURCE_TYPES[format],
      srcset: srcsetFor(format),
    })),
    src: linkImage({
      webPageId,
      imageKey: image.key,
      width: LINK_IMAGE_SRC_WIDTH,
      format: "webp",
    }),
    srcset: srcsetFor("webp"),
    sizes: REFERENCE_IMAGE_SIZES[layout],
    width: image.width,
    height: image.height,
  } satisfies ReferenceImageSources;
};

export const webBlockPicture = (
  details: ExternalReferenceDetails,
  linkImage: ReferenceImageUrls["linkImage"],
) => {
  if (details.provider !== "web" || details.crawlStatus !== "ready" || !details.image) {
    return undefined;
  }

  return {
    layout: "cover" as const,
    sources: referenceImageSources({
      webPageId: details.webPageId,
      image: details.image,
      layout: "cover",
      linkImage,
    }),
  };
};
