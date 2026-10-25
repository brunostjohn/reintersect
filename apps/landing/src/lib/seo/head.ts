import type { MetaTagsProps } from "svelte-meta-tags";
import type { RouteHead, SeoPage } from "./types";
import { FAILED_COPY, MISSING_COPY } from "$lib/components/error/copy";
import {
  ABOUT_JSON_LD,
  COMPARE_SLACK_JSON_LD,
  DESKTOP_JSON_LD,
  HOME_JSON_LD,
  INTEGRATIONS_JSON_LD,
} from "./json-ld";
import {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  DESKTOP_PAGE,
  HOME_PAGE,
  INTEGRATIONS_PAGE,
} from "./pages";
import { SITE_NAME } from "./site";

const TWITTER_HANDLE = "@reintersect";

const THEME_META_TAGS = [{ name: "theme-color", content: "#080809" }] as const;

export const pageMetaTags = (page: SeoPage) =>
  ({
    title: page.title,
    description: page.description,
    canonical: page.url,
    additionalRobotsProps: { maxSnippet: -1, maxImagePreview: "large", maxVideoPreview: -1 },
    openGraph: {
      url: page.url,
      type: "website",
      locale: "en_US",
      siteName: SITE_NAME,
      title: page.title,
      description: page.description,
      images: [{ ...page.shareImage, type: "image/png" }],
    },
    twitter: {
      cardType: "summary_large_image",
      site: TWITTER_HANDLE,
      creator: TWITTER_HANDLE,
      title: page.title,
      description: page.description,
      image: page.shareImage.url,
      imageAlt: page.shareImage.alt,
    },
    additionalMetaTags: THEME_META_TAGS,
  }) satisfies MetaTagsProps;

export const errorMetaTags = (status: number) =>
  ({
    title: `${(status === 404 ? MISSING_COPY : FAILED_COPY).headline.replace(/\.$/, "")} - ${SITE_NAME}`,
    robots: "noindex,nofollow",
    additionalMetaTags: THEME_META_TAGS,
  }) satisfies MetaTagsProps;

export const HOME_META_TAGS = pageMetaTags(HOME_PAGE);

export const ABOUT_META_TAGS = pageMetaTags(ABOUT_PAGE);

export const COMPARE_SLACK_META_TAGS = pageMetaTags(COMPARE_SLACK_PAGE);

export const INTEGRATIONS_META_TAGS = pageMetaTags(INTEGRATIONS_PAGE);

export const DESKTOP_META_TAGS = pageMetaTags(DESKTOP_PAGE);

const ROUTE_HEADS = new Map<string, RouteHead>([
  [
    HOME_PAGE.path,
    { metaTags: HOME_META_TAGS, jsonLd: HOME_JSON_LD, markdownUrl: HOME_PAGE.markdownUrl },
  ],
  [
    ABOUT_PAGE.path,
    { metaTags: ABOUT_META_TAGS, jsonLd: ABOUT_JSON_LD, markdownUrl: ABOUT_PAGE.markdownUrl },
  ],
  [
    COMPARE_SLACK_PAGE.path,
    {
      metaTags: COMPARE_SLACK_META_TAGS,
      jsonLd: COMPARE_SLACK_JSON_LD,
      markdownUrl: COMPARE_SLACK_PAGE.markdownUrl,
    },
  ],
  [
    INTEGRATIONS_PAGE.path,
    {
      metaTags: INTEGRATIONS_META_TAGS,
      jsonLd: INTEGRATIONS_JSON_LD,
      markdownUrl: INTEGRATIONS_PAGE.markdownUrl,
    },
  ],
  [
    DESKTOP_PAGE.path,
    { metaTags: DESKTOP_META_TAGS, jsonLd: DESKTOP_JSON_LD, markdownUrl: DESKTOP_PAGE.markdownUrl },
  ],
]);

export const routeHead = (pathname: string) => ROUTE_HEADS.get(pathname);
