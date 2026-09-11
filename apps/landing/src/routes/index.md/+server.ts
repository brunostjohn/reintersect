import type { RequestHandler } from "./$types";
import { renderHomepageMarkdown } from "$lib/seo/markdown";

export const prerender = true;

export const GET: RequestHandler = () =>
  new Response(renderHomepageMarkdown(), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
