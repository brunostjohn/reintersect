import { internalToolkitSlug } from "@reintersect/effect/schema";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Array, Effect } from "effect";
import { eq } from "@/lib/effect/client";
import { ConnectionsRPCClient, ModelRPCClient } from "@/lib/effect/rpc";
import { chainToolUsage, NO_TOOL_USAGE } from "./chainUsage";

interface ChainToolUsageOptions {
  readonly toolSlugs: readonly string[];
  readonly connectedSlugs: readonly string[];
  readonly enabled: boolean;
}

export const useChainToolUsage = ({
  toolSlugs,
  connectedSlugs,
  enabled,
}: ChainToolUsageOptions) => {
  const toolIds = Array.dedupe(toolSlugs);
  const metas = useQuery(
    eq.queryOptions({
      queryKey: ["agentToolMetas", ...toolIds],
      enabled: enabled && toolIds.length > 0,
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ModelRPCClient;

        return yield* client.GetToolMetas({ toolIds });
      }),
    }),
  );
  const connectedApps = useQueries({
    queries: connectedSlugs.map((slug) => {
      const providerSlug = internalToolkitSlug(slug);

      return eq.queryOptions({
        queryKey: ["agentToolkit", providerSlug],
        enabled: enabled && providerSlug.length > 0,
        staleTime: Number.POSITIVE_INFINITY,
        queryFn: Effect.fnUntraced(function* () {
          const client = yield* ConnectionsRPCClient;

          return yield* client.GetToolkit({ slug: providerSlug });
        }),
      });
    }),
    combine: (results) => connectedSlugs.map((slug, index) => results[index]?.data?.name ?? slug),
  });

  return {
    ...(metas.data === undefined ? NO_TOOL_USAGE : chainToolUsage(toolSlugs, metas.data)),
    connectedApps,
  };
};
