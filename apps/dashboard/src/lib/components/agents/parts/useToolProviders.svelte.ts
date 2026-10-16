import type { ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import { createQueries } from "@tanstack/svelte-query";
import { Array, Effect } from "effect";
import { toolMetaQueryKey } from "$lib/components/connections";
import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
import { eq, ToolMetadataLoader } from "$lib/effect";
import { isMcpToolSlug } from "./connectorItems";
import { mcpToolProviderOf } from "./mcpToolProviders";

export const useToolProviders = (toolSlugs: () => string[]) => {
  const installed = useIntegrationInstalledApps();

  const slugs = $derived(toolSlugs());
  const remoteSlugs = $derived(Array.dedupe(Array.filter(slugs, (slug) => !isMcpToolSlug(slug))));
  const metadataQueries = createQueries(() => ({
    queries: remoteSlugs.map((toolId) =>
      eq.queryOptions({
        queryKey: toolMetaQueryKey(toolId),
        staleTime: Number.POSITIVE_INFINITY,
        retry: false,
        queryFn: Effect.fnUntraced(function* () {
          const loader = yield* ToolMetadataLoader;

          return yield* loader.load(toolId);
        }),
      }),
    ),
  }));
  const resolved = $derived(remoteSlugs.every((_, index) => !metadataQueries[index]?.isPending));
  const metadataBySlug = $derived(
    Object.fromEntries(
      remoteSlugs.flatMap((toolSlug, index) => {
        const metadata = metadataQueries[index]?.data;

        return metadata === undefined ? [] : [[toolSlug, metadata]];
      }),
    ),
  );
  const entries = $derived(
    slugs.map(
      (toolSlug): ToolMetadataEntry => ({
        toolSlug,
        metadata: isMcpToolSlug(toolSlug)
          ? mcpToolProviderOf(toolSlug, installed?.connectors ?? [])
          : metadataBySlug[toolSlug],
      }),
    ),
  );
  return {
    get resolved() {
      return resolved;
    },
    get ready() {
      return resolved && entries.some(({ metadata }) => metadata !== undefined);
    },
    get entries() {
      return entries;
    },
  };
};
