import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { ABOUT_PAGE } from "$lib/seo";
import { markdownResponse, renderAboutMarkdown } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () => markdownResponse(ABOUT_PAGE, renderAboutMarkdown());
