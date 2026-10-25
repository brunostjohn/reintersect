import type { IntegrationsCatalog, IntegrationToolkit } from "$lib/integrations/types";
import type { ComposioToolkitItem } from "./types";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { countLabel, INTEGRATIONS_PAGE_SIZE, isIntegrationGroupId } from "$lib/integrations/search";
import { groupsOf } from "./groups";

const DESCRIPTION_LIMIT = 160;

const EXCLUDED_SLUGS = new Set(["slack", "slackbot", "discord", "discordbot", "granola_mcp"]);

const DASH_RUN = /\s*[\u2013\u2014]\s*/g;

const cleanText = (text: string) => text.replace(DASH_RUN, ", ").replace(/\s+/g, " ").trim();

const trimDescription = (text: string) => {
  const clean = cleanText(text);
  if (clean.length <= DESCRIPTION_LIMIT) return clean;

  const cut = clean.slice(0, DESCRIPTION_LIMIT);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
};

const isListed = (item: ComposioToolkitItem) =>
  !(item.no_auth || item.is_local_toolkit) &&
  item.type !== "custom" &&
  !EXCLUDED_SLUGS.has(item.slug);

const toToolkit = (item: ComposioToolkitItem): IntegrationToolkit => ({
  slug: item.slug,
  name: cleanText(item.name),
  description: trimDescription(item.meta?.description ?? ""),
  groups: groupsOf(item.meta?.categories ?? []),
});

export const integrationsCatalog = (items: readonly ComposioToolkitItem[]) => {
  const listed = items.filter(isListed);
  const toolkits = listed
    .filter((item, index) => listed.findIndex((other) => other.slug === item.slug) === index)
    .map(toToolkit);

  return { countLabel: countLabel(toolkits.length), toolkits } satisfies IntegrationsCatalog;
};

const groupCounts = (toolkits: readonly IntegrationToolkit[]) =>
  Object.keys(INTEGRATIONS_COPY.groups)
    .filter(isIntegrationGroupId)
    .map((id) => ({ id, count: toolkits.filter((toolkit) => toolkit.groups.includes(id)).length }))
    .filter((group) => group.count > 0);

export const integrationsPageData = (catalog: IntegrationsCatalog) => ({
  countLabel: catalog.countLabel,
  total: catalog.toolkits.length,
  groups: groupCounts(catalog.toolkits),
  toolkits: catalog.toolkits.slice(0, INTEGRATIONS_PAGE_SIZE),
});
