import type { IntegrationGroupId } from "$lib/copy/integrations";
import type { IntegrationToolkit, ToolkitSearchOptions } from "./types";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { TOOLKIT_LOGO_PATH } from "$lib/links";

export const INTEGRATIONS_PAGE_SIZE = 48;

const ANALYTICS_QUERY_LIMIT = 60;

const MATCH_ORDER = ["name-prefix", "name", "description"] as const;

const BUILT_IN_SLUGS = new Set(["github", "linear"]);

const COUNT_FORMAT = new Intl.NumberFormat("en-US");

export const formatCount = (count: number) => COUNT_FORMAT.format(count);

export const countLabel = (total: number) => formatCount(Math.floor(total / 100) * 100);

export const isIntegrationGroupId = (id: string): id is IntegrationGroupId =>
  Object.hasOwn(INTEGRATIONS_COPY.groups, id);

export const isBuiltInToolkit = (toolkit: IntegrationToolkit) => BUILT_IN_SLUGS.has(toolkit.slug);

export const toolkitLogoUrl = (slug: string) => `${TOOLKIT_LOGO_PATH}/${encodeURIComponent(slug)}`;

export const toolkitMonogram = (name: string) => name.trim().charAt(0).toUpperCase();

export const normalizeQuery = (query: string) => query.trim().toLowerCase();

export const analyticsQuery = (query: string) =>
  normalizeQuery(query).slice(0, ANALYTICS_QUERY_LIMIT);

const matchRank = (toolkit: IntegrationToolkit, needle: string) => {
  const name = toolkit.name.toLowerCase();

  if (name.startsWith(needle)) return "name-prefix";
  if (name.includes(needle)) return "name";
  if (toolkit.description.toLowerCase().includes(needle)) return "description";

  return null;
};

export const searchToolkits = ({ toolkits, query, category }: ToolkitSearchOptions) => {
  const needle = normalizeQuery(query);
  const inCategory =
    category === null ? toolkits : toolkits.filter((toolkit) => toolkit.groups.includes(category));

  if (needle === "") return inCategory;

  const ranked = inCategory.map((toolkit) => ({ toolkit, rank: matchRank(toolkit, needle) }));

  return MATCH_ORDER.flatMap((rank) =>
    ranked.filter((entry) => entry.rank === rank).map((entry) => entry.toolkit),
  );
};
