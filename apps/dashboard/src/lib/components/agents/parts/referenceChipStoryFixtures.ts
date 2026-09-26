import type { WebReferenceDetails } from "@reintersect/effect/schema";
import type { WebSearchSource } from "./webSearchSources";

export const STORY_SOURCES: readonly WebSearchSource[] = [
  {
    hostname: "fortune.com",
    url: "https://fortune.com/2026/06/01/anthropic-files-ipo/",
    title: "Anthropic confidentially files for IPO",
    publishedDate: "2026-06-01",
  },
  {
    hostname: "www.reuters.com",
    url: "https://www.reuters.com/technology/vercel-ai-sdk-7/",
    title: "Vercel ships AI SDK 7",
    publishedDate: "2026-05-02",
  },
  { hostname: "svelte.dev", url: "https://svelte.dev/blog/runes", title: "Introducing runes" },
  { hostname: "vercel.com", url: "https://vercel.com/blog/ai-sdk-6" },
  { hostname: "unreachable.example.org", url: "https://unreachable.example.org/launch" },
];

const hostOf = (url: string) => new URL(url).hostname;

export const readyWebDetails = (source: WebSearchSource): WebReferenceDetails => ({
  provider: "web",
  kind: "page",
  identifier: source.url,
  url: source.url,
  title: source.title ?? hostOf(source.url),
  description: "A short summary of the page, read from its metadata.",
  webPageId: `web_page_${hostOf(source.url)}`,
  host: hostOf(source.url),
  siteName: source.hostname,
  ogType: "article",
  publishedAt: source.publishedDate ?? null,
  author: null,
  lang: "en",
  contentType: "text/html",
  canonicalUrl: source.url,
  finalUrl: source.url,
  image: null,
  favicon: { id: `favicon_${hostOf(source.url)}`, key: `links/favicons/${hostOf(source.url)}` },
  crawlStatus: "ready",
  failure: null,
  fetchedAt: "2026-09-21T09:00:00.000Z",
});

export const failedWebDetails = (source: WebSearchSource): WebReferenceDetails => ({
  ...readyWebDetails(source),
  title: hostOf(source.url),
  description: null,
  siteName: null,
  ogType: null,
  publishedAt: null,
  lang: null,
  contentType: null,
  canonicalUrl: null,
  finalUrl: null,
  favicon: null,
  crawlStatus: "failed",
  failure: "unreachable",
});
