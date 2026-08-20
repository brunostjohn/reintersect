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
  const names = $derived(
    slugs.flatMap((_, index) => {
      const name = toolkitQueries[index]?.data?.name;

      return name ? [name] : [];
    }),
  );

  return {
    get names() {
      return names;
    },
  };
};
