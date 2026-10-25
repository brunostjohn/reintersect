import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { INTEGRATIONS_PAGE } from "$lib/seo";
import { markdownResponse, renderIntegrationsMarkdown } from "$lib/seo/markdown";
import { loadIntegrationsCatalog } from "$lib/server/integrations";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = async ({ fetch }) =>
  markdownResponse(
    INTEGRATIONS_PAGE,
    renderIntegrationsMarkdown(await loadIntegrationsCatalog(fetch)),
  );
