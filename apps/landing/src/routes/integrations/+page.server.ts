import type { Config } from "@sveltejs/adapter-vercel";
import type { PageServerLoad } from "./$types";
import { integrationsPageData, loadIntegrationsCatalog } from "$lib/server/integrations";

export const config: Config = { isr: { expiration: 3600, allowQuery: [] } };

export const load: PageServerLoad = async ({ fetch }) =>
  integrationsPageData(await loadIntegrationsCatalog(fetch));
