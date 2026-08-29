import { createQueries } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toolkitQueryKey } from "$lib/components/connections";
import { ConnectionsRPCClient, eq } from "$lib/effect";

export const useToolkitNames = (toolkitSlugs: () => string[]) => {
  const slugs = $derived(toolkitSlugs());
  const toolkitQueries = createQueries(() => ({
    queries: slugs.map((slug) =>
      eq.queryOptions({
        queryKey: toolkitQueryKey(slug),
        staleTime: Number.POSITIVE_INFINITY,
        queryFn: Effect.fnUntraced(function* () {
          const client = yield* ConnectionsRPCClient;

          return yield* client.GetToolkit({ slug });
        }),
      }),
    ),
  }));
  const resolved = $derived(
    slugs.flatMap((slug, index) => {
      const name = toolkitQueries[index]?.data?.name;

      return name ? [[slug, name] as const] : [];
    }),
  );
  const names = $derived(resolved.map(([, name]) => name));
  const nameBySlug = $derived(new Map(resolved));

  return {
    get names() {
      return names;
    },
    nameFor: (slug: string) => nameBySlug.get(slug),
  };
};
