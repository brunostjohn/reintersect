import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { renderLlmsTxt } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () =>
  new Response(renderLlmsTxt(), { headers: { "content-type": "text/plain; charset=utf-8" } });
