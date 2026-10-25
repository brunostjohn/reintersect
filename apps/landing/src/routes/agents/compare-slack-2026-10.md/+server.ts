import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { COMPARE_SLACK_PAGE } from "$lib/seo";
import { markdownResponse, renderCompareSlackMarkdown } from "$lib/seo/markdown";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = () =>
  markdownResponse(COMPARE_SLACK_PAGE, renderCompareSlackMarkdown());
