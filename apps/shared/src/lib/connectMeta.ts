import type { MetaTagsProps } from "svelte-meta-tags";
import { m } from "@reintersect/copy/messages";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  SHARED_ROBOTS,
  SHARED_TWITTER_HANDLE,
} from "$lib/constants";

export interface ConnectMetaTagsOptions {
  readonly title: string;
  readonly pageTitle?: string;
  readonly description: string;
  readonly type: "website" | "article";
  readonly shareOrigin: string;
  readonly pagePath: string;
  readonly imagePath: string;
  readonly imageAlt: string;
}

export const connectMetaTags = ({
  title,
  pageTitle = title,
  description,
  type,
  shareOrigin,
  pagePath,
  imagePath,
  imageAlt,
}: ConnectMetaTagsOptions) => {
  const base = shareOrigin.replace(/\/+$/u, "");
  const pageUrl = `${base}${pagePath}`;
  const image = `${base}${imagePath}`;

  return {
    title: pageTitle,
    description,
    canonical: pageUrl,
    robots: SHARED_ROBOTS,
    openGraph: {
      url: pageUrl,
      type,
      siteName: m.sidebar_chrome_brand_name(),
      title,
      description,
      images: [
        {
          url: image,
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          type: "image/png",
          alt: imageAlt,
        },
      ],
    },
    twitter: {
      cardType: "summary_large_image",
      site: SHARED_TWITTER_HANDLE,
      title,
      description,
      image,
      imageAlt,
    },
  } satisfies MetaTagsProps;
};

export const connectTitleMeta = (title: string) =>
  ({ title, robots: SHARED_ROBOTS }) satisfies MetaTagsProps;
