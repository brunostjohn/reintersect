import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { DESKTOP_PAGE } from "$lib/seo";
import { markdownResponse, renderDesktopMarkdown } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () => markdownResponse(DESKTOP_PAGE, renderDesktopMarkdown());
