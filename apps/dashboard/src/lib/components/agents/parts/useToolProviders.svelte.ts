import type { ToolMetadataEntry, ToolProvider } from "$lib/components/agents/parts/activity";
import { createQueries } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { getToolProviders } from "$lib/components/agents/parts/activity";
import { toolMetaQueryKey } from "$lib/components/connections";
import { eq, ToolMetadataLoader } from "$lib/effect";

export const useToolProviders = (toolSlugs: () => string[]) => {
  const slugs = $derived(toolSlugs());
  const metadataQueries = createQueries(() => ({
    queries: slugs.map((toolId) =>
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
  const resolved = $derived(slugs.every((_, index) => metadataQueries[index]?.data !== undefined));
  const entries = $derived(
    slugs.map(
      (toolSlug, index): ToolMetadataEntry => ({
        toolSlug,
        metadata: metadataQueries[index]?.data,
      }),
    ),
  );
  const resolvedProviders = $derived(resolved ? getToolProviders(entries) : []);

  let lastResolved = $state<ToolProvider[]>([]);

  $effect(() => {
    if (resolvedProviders.length > 0) lastResolved = resolvedProviders;
  });

  const providers = $derived(resolvedProviders.length > 0 ? resolvedProviders : lastResolved);

  return {
    get ready() {
      return providers.length > 0;
    },
    get providers() {
      return providers;
    },
  };
};
