import type { RequestHandler } from "./$types";
import { SITE_URL } from "$lib/seo";

export const prerender = true;

const ROBOTS_TXT = `User-agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=yes

Sitemap: ${SITE_URL}/sitemap.xml
`;

export const GET: RequestHandler = () =>
  new Response(ROBOTS_TXT, { headers: { "content-type": "text/plain; charset=utf-8" } });
