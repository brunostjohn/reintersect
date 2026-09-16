import type { JsonLdProps, MetaTagsProps } from "svelte-meta-tags";
import { FAILED_COPY, MISSING_COPY } from "$lib/components/error/copy";

export const SITE_URL = "https://reintersect.com";
export const HOMEPAGE_URL = new URL("/", SITE_URL).href;
export const SITE_NAME = "Reintersect";
export const HOMEPAGE_TITLE = "Reintersect - discuss, decide, and put agents to work.";
export const HOMEPAGE_DESCRIPTION =
  "Reintersect is where teams building ambitious things turn conversations into decisions, and decisions into work done by agents. Get early access.";
export const ORGANIZATION_DESCRIPTION =
  "Reintersect is where teams building ambitious things turn conversations into decisions, and decisions into work done by agents.";
export const HOMEPAGE_CONTENT_REVISION = "2026-09-16T18:53:57Z";
export const HOMEPAGE_MARKDOWN_URL = `${SITE_URL}/agents/homepage-2026-09.md`;
const OG_IMAGE_PATH = "/homepage-og.png";
const OG_IMAGE_WIDTH = 2400;
const OG_IMAGE_HEIGHT = 1260;
const TWITTER_HANDLE = "@reintersect";
const THEME_COLOR = "#080809";

const OG_IMAGE_URL = `${SITE_URL}${OG_IMAGE_PATH}?v=2`;
const OG_IMAGE_ALT =
  "The Reintersect wordmark above the product: a team conversation with its published Decision and the completed agent run beneath it.";
const THEME_META_TAGS = [{ name: "theme-color", content: THEME_COLOR }] as const;

export const HOMEPAGE_META_TAGS: MetaTagsProps = {
  title: HOMEPAGE_TITLE,
  description: HOMEPAGE_DESCRIPTION,
  canonical: HOMEPAGE_URL,
  additionalRobotsProps: { maxSnippet: -1, maxImagePreview: "large", maxVideoPreview: -1 },
  openGraph: {
    url: HOMEPAGE_URL,
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    title: HOMEPAGE_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_URL,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        type: "image/png",
        alt: OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    cardType: "summary_large_image",
    site: TWITTER_HANDLE,
    creator: TWITTER_HANDLE,
    title: HOMEPAGE_TITLE,
    description: HOMEPAGE_DESCRIPTION,
    image: OG_IMAGE_URL,
    imageAlt: OG_IMAGE_ALT,
  },
  additionalMetaTags: THEME_META_TAGS,
};

export const errorMetaTags = (status: number): MetaTagsProps => ({
  title: `${(status === 404 ? MISSING_COPY : FAILED_COPY).headline} | ${SITE_NAME}`,
  robots: "noindex,nofollow",
  additionalMetaTags: THEME_META_TAGS,
});

export const SITE_JSON_LD = [
  {
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: HOMEPAGE_URL,
    description: ORGANIZATION_DESCRIPTION,
    email: "hello@reintersect.com",
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/pwa-512x512.png`,
      width: 512,
      height: 512,
    },
    sameAs: ["https://x.com/reintersect", "https://linkedin.com/company/reintersect"],
    address: {
      "@type": "PostalAddress",
      streetAddress: "21 Geary St, STE 650 Suite #534",
      addressLocality: "San Francisco",
      addressRegion: "CA",
      postalCode: "94108",
      addressCountry: "US",
    },
  },
  {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: HOMEPAGE_URL,
    name: SITE_NAME,
    description: ORGANIZATION_DESCRIPTION,
    inLanguage: "en",
    publisher: { "@id": `${SITE_URL}/#organization` },
  },
] satisfies NonNullable<JsonLdProps["schema"]>;
