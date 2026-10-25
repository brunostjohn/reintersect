import type { SeoPage, ShareImage } from "./types";
import { ABOUT_COPY } from "$lib/copy/about";
import { COMPARE_COPY } from "$lib/copy/compare";
import { DESKTOP_COPY } from "$lib/copy/desktop";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { SITE_META } from "$lib/copy/site";
import { siteUrl } from "./site";

type SeoPageOptions = Omit<SeoPage, "url" | "markdownUrl">;

export const HOMEPAGE_CONTENT_REVISION = "2026-10-25T18:00:00Z";

const SEO_REVISION = "2026-10-25T18:00:00Z";

const shareImage = (path: string, alt: string): ShareImage => ({
  url: siteUrl(path),
  width: 2400,
  height: 1260,
  alt,
});

export const SHARE_IMAGE = shareImage("/homepage-og.png?v=3", SITE_META.shareImageAlt);

const seoPage = (options: SeoPageOptions): SeoPage => ({
  ...options,
  url: siteUrl(options.path),
  markdownUrl: siteUrl(options.markdownPath),
});

export const HOME_PAGE = seoPage({
  path: "/",
  title: SITE_META.homeTitle,
  description: SITE_META.homeDescription,
  markdownPath: "/agents/homepage-2026-10.md",
  revision: HOMEPAGE_CONTENT_REVISION,
  shareImage: SHARE_IMAGE,
});

export const ABOUT_PAGE = seoPage({
  path: "/about",
  title: ABOUT_COPY.title,
  description: ABOUT_COPY.description,
  markdownPath: "/agents/about-2026-10.md",
  revision: SEO_REVISION,
  shareImage: shareImage("/og/about.png?v=1", ABOUT_COPY.shareImageAlt),
});

export const COMPARE_SLACK_PAGE = seoPage({
  path: "/compare/slack",
  title: COMPARE_COPY.title,
  description: COMPARE_COPY.description,
  markdownPath: "/agents/compare-slack-2026-10.md",
  revision: SEO_REVISION,
  shareImage: shareImage("/og/compare-slack.png?v=1", COMPARE_COPY.shareImageAlt),
});

export const INTEGRATIONS_PAGE = seoPage({
  path: "/integrations",
  title: INTEGRATIONS_COPY.title,
  description: INTEGRATIONS_COPY.description,
  markdownPath: "/agents/integrations-2026-10.md",
  revision: SEO_REVISION,
  shareImage: shareImage("/og/integrations.png?v=1", INTEGRATIONS_COPY.shareImageAlt),
});

export const DESKTOP_PAGE = seoPage({
  path: "/desktop",
  title: DESKTOP_COPY.title,
  description: DESKTOP_COPY.description,
  markdownPath: "/agents/desktop-2026-10.md",
  revision: SEO_REVISION,
  shareImage: shareImage("/og/desktop.png?v=1", DESKTOP_COPY.shareImageAlt),
});

export const SEO_PAGES = [
  HOME_PAGE,
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  INTEGRATIONS_PAGE,
  DESKTOP_PAGE,
] as const;
