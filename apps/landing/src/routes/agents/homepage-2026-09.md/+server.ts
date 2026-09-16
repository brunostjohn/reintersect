import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { renderHomepageMarkdown } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () =>
  new Response(renderHomepageMarkdown(), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
