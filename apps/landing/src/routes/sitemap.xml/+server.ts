import type { RequestHandler } from "./$types";
import { HOMEPAGE_CONTENT_REVISION, HOMEPAGE_URL } from "$lib/seo";

export const prerender = true;

const SITEMAP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${HOMEPAGE_URL}</loc>
    <lastmod>${HOMEPAGE_CONTENT_REVISION}</lastmod>
  </url>
</urlset>
`;

export const GET: RequestHandler = () =>
  new Response(SITEMAP_XML, { headers: { "content-type": "application/xml; charset=utf-8" } });
