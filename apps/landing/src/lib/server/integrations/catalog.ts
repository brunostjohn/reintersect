import type { CatalogFetch, ComposioToolkitItem, ComposioToolkitPage } from "./types";
import { error } from "@sveltejs/kit";
import { env } from "$env/dynamic/private";
import { integrationsCatalog } from "./toolkits";

interface PageRequest {
  fetch: CatalogFetch;
  apiKey: string;
  cursor: string | null;
}

const TOOLKITS_URL = "https://backend.composio.dev/api/v3.1/toolkits";

const PAGE_LIMIT = 1000;

const MAX_PAGES = 20;

const SERVICE_UNAVAILABLE = 503;

const fetchPage = async ({ fetch, apiKey, cursor }: PageRequest) => {
  const url = new URL(TOOLKITS_URL);
  url.searchParams.set("sort_by", "usage");
  url.searchParams.set("limit", String(PAGE_LIMIT));
  if (cursor) url.searchParams.set("cursor", cursor);

  const response = await fetch(url, { headers: { "x-api-key": apiKey } });
  if (!response.ok) error(SERVICE_UNAVAILABLE);

  const page: ComposioToolkitPage = await response.json();
  return page;
};

const fetchItems = async (
  request: PageRequest,
  pages: number,
): Promise<readonly ComposioToolkitItem[]> => {
  const page = await fetchPage(request);
  const next = page.next_cursor ?? null;

  if (next === null || page.items.length === 0 || pages + 1 >= MAX_PAGES) return page.items;

  return [...page.items, ...(await fetchItems({ ...request, cursor: next }, pages + 1))];
};

export const loadIntegrationsCatalog = async (fetch: CatalogFetch) => {
  const apiKey = env.COMPOSIO_API_KEY;
  if (!apiKey) error(SERVICE_UNAVAILABLE);

  return integrationsCatalog(await fetchItems({ fetch, apiKey, cursor: null }, 0));
};
