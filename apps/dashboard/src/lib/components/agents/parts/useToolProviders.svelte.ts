import type { ToolMetadataEntry } from "$lib/components/agents/parts/activity";
import { createQueries } from "@tanstack/svelte-query";
import { Array, Effect } from "effect";
import { toolMetaQueryKey } from "$lib/components/connections";
import { eq, ToolMetadataLoader } from "$lib/effect";

export const useToolProviders = (toolSlugs: () => string[]) => {
  const slugs = $derived(toolSlugs());
  const uniqueSlugs = $derived(Array.dedupe(slugs));
  const metadataQueries = createQueries(() => ({
    queries: uniqueSlugs.map((toolId) =>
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
  const resolved = $derived(uniqueSlugs.every((_, index) => !metadataQueries[index]?.isPending));
  const metadataBySlug = $derived(
    Object.fromEntries(
      uniqueSlugs.flatMap((toolSlug, index) => {
        const metadata = metadataQueries[index]?.data;

        return metadata === undefined ? [] : [[toolSlug, metadata]];
      }),
    ),
  );
  const entries = $derived(
    slugs.map((toolSlug): ToolMetadataEntry => ({ toolSlug, metadata: metadataBySlug[toolSlug] })),
  );
  return {
    get ready() {
      return resolved && entries.some(({ metadata }) => metadata !== undefined);
    },
    get entries() {
      return entries;
    },
  };
};
