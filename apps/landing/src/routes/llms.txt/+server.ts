import type { RequestHandler } from "./$types";
import { renderLlmsTxt } from "$lib/seo/markdown";

export const prerender = true;

export const GET: RequestHandler = () =>
  new Response(renderLlmsTxt(), { headers: { "content-type": "text/plain; charset=utf-8" } });
