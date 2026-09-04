import { createQueries } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toolkitQueryKey } from "$lib/components/connections";
import {
  internalToolkitSlug,
  presentToolkit,
} from "$lib/components/connections/providerPresentation";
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

          return yield* client.GetToolkit({ slug: internalToolkitSlug(slug) });
        }),
      }),
    ),
  }));
  const resolved = $derived(
    slugs.flatMap((slug, index) => {
      const name = toolkitQueries[index]?.data?.name;

      return name ? [{ slug, ...presentToolkit({ slug, name }) }] : [];
    }),
  );
  const names = $derived(resolved.map(({ name }) => name));
  const connectedNames = $derived(
    resolved.flatMap(({ kind, name }) => (kind === "connectedApp" ? [name] : [])),
  );
  const nameBySlug = $derived(new Map(resolved.map(({ slug, name }) => [slug, name])));

  return {
    get names() {
      return names;
    },
    get connectedNames() {
      return connectedNames;
    },
    nameFor: (slug: string) => nameBySlug.get(slug) ?? presentToolkit({ slug, name: slug }).name,
  };
};
