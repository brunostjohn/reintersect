import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { HOME_PAGE } from "$lib/seo";
import { markdownResponse, renderHomepageMarkdown } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () => markdownResponse(HOME_PAGE, renderHomepageMarkdown());
