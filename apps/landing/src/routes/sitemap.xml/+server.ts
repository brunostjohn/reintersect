import type { SeoPage } from "$lib/seo";
import type { RequestHandler } from "./$types";
import { SEO_PAGES } from "$lib/seo";

export const prerender = true;

const xmlText = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const sitemapEntry = (page: SeoPage) => [
  "  <url>",
  `    <loc>${xmlText(page.url)}</loc>`,
  `    <lastmod>${page.revision}</lastmod>`,
  "    <image:image>",
  `      <image:loc>${xmlText(page.shareImage.url)}</image:loc>`,
  "    </image:image>",
  "  </url>",
];

const SITEMAP_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ...SEO_PAGES.flatMap(sitemapEntry),
  "</urlset>",
  "",
].join("\n");

export const GET: RequestHandler = () =>
  new Response(SITEMAP_XML, { headers: { "content-type": "application/xml; charset=utf-8" } });
