import type { Config } from "@sveltejs/adapter-vercel";
import type { IntegrationsCatalogIndex } from "$lib/integrations/types";
import type { RequestHandler } from "./$types";
import { json } from "@sveltejs/kit";
import { loadIntegrationsCatalog } from "$lib/server/integrations";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const GET: RequestHandler = async ({ fetch }) => {
  const { toolkits } = await loadIntegrationsCatalog(fetch);

  return json({ toolkits } satisfies IntegrationsCatalogIndex);
};
